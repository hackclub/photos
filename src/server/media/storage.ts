import type { Readable } from "node:stream";
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  type GetObjectCommandInput,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { numberEnv, requireEnv } from "@/server/env";
import { isMissingObject } from "./storage-errors";

const Bucket = requireEnv("S3_BUCKET_NAME");
const IMMUTABLE = "max-age=31536000, immutable";
const HOUR = 60 * 60;

function createClient() {
  const host = process.env.S3_ENDPOINT;
  const endpoint =
    host && !/^https?:\/\//i.test(host) ? `https://${host}` : host;
  const pathStyle = process.env.S3_FORCE_PATH_STYLE;
  const maxSockets = numberEnv("S3_MAX_SOCKETS", {
    fallback: 100,
    min: 10,
    max: 200,
  });
  return new S3Client({
    endpoint,
    region: process.env.S3_REGION?.trim() || "auto",
    forcePathStyle: pathStyle
      ? pathStyle === "true"
      : endpoint?.includes(".r2.cloudflarestorage.com"),
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    credentials: {
      accessKeyId: requireEnv("S3_ACCESS_KEY_ID"),
      secretAccessKey: requireEnv("S3_SECRET_ACCESS_KEY"),
    },
    requestHandler: {
      connectionTimeout: 10_000,
      socketTimeout: 120_000,
      requestTimeout: 10 * 60_000,
      throwOnRequestTimeout: true,
      httpsAgent: { keepAlive: true, maxSockets, maxFreeSockets: 10 },
    },
  });
}

const globals = globalThis as { photosS3?: S3Client };
globals.photosS3 ??= createClient();
const s3 = globals.photosS3;

export function getObject(
  key: string,
  {
    signal,
    ...conditions
  }: Pick<
    GetObjectCommandInput,
    "Range" | "IfMatch" | "IfNoneMatch" | "IfModifiedSince"
  > & { signal?: AbortSignal } = {},
) {
  return s3.send(new GetObjectCommand({ Bucket, Key: key, ...conditions }), {
    abortSignal: signal,
  });
}

/** Reads a whole object into memory, and gives up once it's over `maxBytes`. */
export async function readBody(body: unknown, maxBytes: number) {
  if (!body) throw new Error("The stored file had no body");
  const stream = body as Readable;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of stream as AsyncIterable<Uint8Array>) {
    size += chunk.length;
    if (size > maxBytes) {
      stream.destroy();
      throw new Error("The stored file is over the processing limit");
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

/** Null when there is no such object. Any other failure throws. */
export async function headObject(key: string, signal?: AbortSignal) {
  try {
    const head = await s3.send(new HeadObjectCommand({ Bucket, Key: key }), {
      abortSignal: signal,
    });
    return { size: head.ContentLength ?? 0, etag: head.ETag };
  } catch (error) {
    if (isMissingObject(error)) return null;
    throw error;
  }
}

export async function putObject(
  key: string,
  body: Buffer | Uint8Array,
  contentType: string,
) {
  await s3.send(
    new PutObjectCommand({
      Bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: IMMUTABLE,
    }),
  );
}

export async function deleteObject(key: string) {
  await s3.send(new DeleteObjectCommand({ Bucket, Key: key }));
}

export async function deleteObjects(keys: string[]) {
  for (let i = 0; i < keys.length; i += 1000) {
    const Objects = keys.slice(i, i + 1000).map((Key) => ({ Key }));
    await s3.send(
      new DeleteObjectsCommand({ Bucket, Delete: { Objects, Quiet: true } }),
    );
  }
}

/** One page of up to 1,000 objects. */
export async function listObjects(cursor?: string) {
  const page = await s3.send(
    new ListObjectsV2Command({ Bucket, ContinuationToken: cursor }),
  );
  return { objects: page.Contents ?? [], cursor: page.NextContinuationToken };
}

export const signUpload = (
  key: string,
  contentType: string,
  expiresIn = HOUR,
) =>
  getSignedUrl(
    s3,
    new PutObjectCommand({ Bucket, Key: key, ContentType: contentType }),
    { expiresIn },
  );

/** Lets the browser read straight from storage instead of through this server. */
export const signDownload = (
  key: string,
  options: {
    contentType?: string;
    disposition?: string;
    cacheControl?: string;
    expiresIn?: number;
  } = {},
) =>
  getSignedUrl(
    s3,
    new GetObjectCommand({
      Bucket,
      Key: key,
      ResponseContentType: options.contentType,
      ResponseContentDisposition: options.disposition,
      ResponseCacheControl: options.cacheControl,
    }),
    { expiresIn: options.expiresIn ?? HOUR },
  );

const DERIVATIVE_WINDOW = 120;

/**
 * The same URL for two minutes, so a scrolling album reuses it. Browsers may
 * keep the JPEG for no longer than that, or a blur or deletion wouldn't show.
 */
export function signDerivative(key: string) {
  const now = Math.floor(Date.now() / 1000);
  return getSignedUrl(
    s3,
    new GetObjectCommand({
      Bucket,
      Key: key,
      ResponseCacheControl: `private, max-age=${DERIVATIVE_WINDOW}`,
      ResponseContentType: "image/jpeg",
      ResponseContentDisposition: "inline",
    }),
    {
      signingDate: new Date((now - (now % DERIVATIVE_WINDOW)) * 1000),
      expiresIn: DERIVATIVE_WINDOW * 2,
    },
  );
}

export async function createMultipartUpload(key: string, contentType: string) {
  const { UploadId } = await s3.send(
    new CreateMultipartUploadCommand({
      Bucket,
      Key: key,
      ContentType: contentType,
      CacheControl: IMMUTABLE,
    }),
  );
  if (!UploadId) throw new Error("Storage didn't start the upload");
  return UploadId;
}

type Part = { key: string; uploadId: string; partNumber: number };

export const signPart = ({ key, uploadId, partNumber }: Part) =>
  getSignedUrl(
    s3,
    new UploadPartCommand({
      Bucket,
      Key: key,
      UploadId: uploadId,
      PartNumber: partNumber,
    }),
    { expiresIn: HOUR },
  );

export async function uploadPart(
  { key, uploadId, partNumber }: Part,
  body: Buffer,
  signal: AbortSignal,
) {
  const { ETag } = await s3.send(
    new UploadPartCommand({
      Bucket,
      Key: key,
      UploadId: uploadId,
      PartNumber: partNumber,
      Body: body,
      ContentLength: body.length,
    }),
    { abortSignal: signal },
  );
  if (!ETag) throw new Error("Storage didn't confirm a part");
  return ETag;
}

export async function completeMultipartUpload(
  key: string,
  uploadId: string,
  Parts: { ETag: string; PartNumber: number }[],
) {
  await s3.send(
    new CompleteMultipartUploadCommand({
      Bucket,
      Key: key,
      UploadId: uploadId,
      MultipartUpload: { Parts },
    }),
  );
}

export async function abortMultipartUpload(key: string, uploadId: string) {
  await s3.send(
    new AbortMultipartUploadCommand({ Bucket, Key: key, UploadId: uploadId }),
  );
}
