import type { Readable } from "node:stream";
import { GetObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { sql } from "drizzle-orm";
import { createLimiter } from "@/lib/concurrency";
import { db } from "@/server/db";
import { media } from "@/server/db/schema";
import { logger } from "@/server/logger";
import { type ExifData, extractExifData } from "./exif";
import { createSharp, MAX_BUFFERED_IMAGE_BYTES } from "./image-processing";
import { deleteFromS3Batch, S3_BUCKET_NAME, s3Client, uploadToS3 } from "./storage";
import { isMissingObject } from "./storage-errors";
import { timeMediaStep } from "./timing";

/**
 * One server-owned image pipeline.
 *
 *  s = small thumbnail (fit inside 320px, aspect ratio preserved)
 *  t = large thumbnail (fit inside 720px)
 *  d = display image   (fit inside 2048px)
 *
 * Derivatives are generated from the original, stored in S3 and served by the
 * /media route. Missing derivatives are generated before responding; overload
 * and storage failures are reported as retryable responses.
 */
export type DerivativeKind = "s" | "t" | "d";

const SPECS: Record<DerivativeKind, { size: number; quality: number }> = {
  s: { size: 320, quality: 68 },
  t: { size: 720, quality: 72 },
  d: { size: 2048, quality: 82 },
};

// Bound both processing and queued work. In particular, do not download all
// original images while waiting for a decoder slot.
const withSlot = createLimiter(3, 64, "Derivative generation", "derivs-v2");

const globalState = globalThis as typeof globalThis & {
  __photosDerivativeFlights?: Map<string, Promise<string>>;
  __photosKnownDerivatives?: Map<string, number>;
};
globalState.__photosDerivativeFlights ??= new Map();
const flights = globalState.__photosDerivativeFlights;

// A gallery asks for the same thumbnails over and over. Remembering which ones
// exist for a few minutes saves a storage round trip on each of them.
const KNOWN_TTL_MS = 5 * 60_000;
const KNOWN_MAX = 20_000;
globalState.__photosKnownDerivatives ??= new Map();
const known = globalState.__photosKnownDerivatives;

function remember(key: string) {
  if (known.size >= KNOWN_MAX) known.clear();
  known.set(key, Date.now() + KNOWN_TTL_MS);
}

export function isKnownDerivative(key: string) {
  return (known.get(key) ?? 0) > Date.now();
}

export function derivativeKey(
  mediaId: string,
  tag: string,
  kind: DerivativeKind,
) {
  return `derived/${mediaId}/${tag}/${kind}.jpg`;
}

async function objectExists(key: string) {
  try {
    await s3Client.send(
      new HeadObjectCommand({ Bucket: S3_BUCKET_NAME, Key: key }),
    );
    return true;
  } catch (error) {
    // Only a genuinely missing object is worth rebuilding. Permission,
    // throttling and outage errors must not trigger repeated original decodes.
    if (isMissingObject(error)) return false;
    throw error;
  }
}

export async function readObject(key: string): Promise<Buffer> {
  const response = await s3Client.send(
    new GetObjectCommand({ Bucket: S3_BUCKET_NAME, Key: key }),
  );
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of response.Body as Readable) {
    const buf = Buffer.from(chunk);
    size += buf.length;
    if (size > MAX_BUFFERED_IMAGE_BYTES) {
      (response.Body as Readable).destroy();
      throw new Error("Image source exceeds the server processing limit");
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

export async function encodeDerivative(
  source: Buffer,
  kind: DerivativeKind,
): Promise<{ data: Buffer; width: number; height: number }> {
  const { size, quality } = SPECS[kind];
  const attempt = (rotate: boolean) => {
    let image = createSharp(source, { failOn: "none" });
    if (rotate) image = image.rotate();
    return image
      .resize({
        width: size,
        height: size,
        fit: "inside",
        withoutEnlargement: true,
      })
      .flatten({ background: "#0b0b0c" })
      .jpeg({ quality, mozjpeg: true, progressive: true })
      .toBuffer({ resolveWithObject: true });
  };
  let result: Awaited<ReturnType<typeof attempt>>;
  try {
    result = await attempt(true);
  } catch {
    // Some files carry broken EXIF orientation; retry without it.
    result = await attempt(false);
  }
  return {
    data: result.data,
    width: result.info.width,
    height: result.info.height,
  };
}

export async function ensureDerivative(options: {
  mediaId: string;
  /** A function is only called when the file has to be built. */
  sourceKey: string | (() => Promise<string>);
  tag: string;
  kind: DerivativeKind;
  sourceBuffer?: Buffer;
  force?: boolean;
  /** The route just received a storage 404 for this exact key. */
  missing?: boolean;
  /** A client retried after failing to read the signed object. */
  recheck?: boolean;
}): Promise<string> {
  const {
    mediaId,
    sourceKey,
    tag,
    kind,
    sourceBuffer,
    force,
    missing,
    recheck,
  } = options;
  const key = derivativeKey(mediaId, tag, kind);
  if (!force && !missing && !recheck && isKnownDerivative(key)) return key;
  const inFlight = flights.get(key);
  if (inFlight) return timeMediaStep(`deriv_${kind}_inflight`, () => inFlight);

  const flight = (async () => {
    if (
      !force &&
      !missing &&
      (await timeMediaStep(`deriv_${kind}_head`, () => objectExists(key)))
    ) {
      remember(key);
      return key;
    }
    // Resolved before taking a slot: building the source needs one too.
    const from = typeof sourceKey === "string" ? sourceKey : await sourceKey();
    await timeMediaStep(`deriv_${kind}_work`, () =>
      withSlot(async () => {
        const source =
          sourceBuffer ??
          (await timeMediaStep(`deriv_${kind}_get`, () => readObject(from)));
        const { data } = await timeMediaStep(`deriv_${kind}_encode`, () =>
          encodeDerivative(source, kind),
        );
        await timeMediaStep(`deriv_${kind}_put`, () =>
          uploadToS3(data, key, "image/jpeg"),
        );
        if (kind === "t") await storeImagePlaceholder(mediaId, data, tag);
      }),
    );
    remember(key);
    return key;
  })();
  flights.set(key, flight);
  try {
    return await flight;
  } catch (error) {
    logger.error({ mediaId, kind, error }, "derivative generation failed");
    throw error;
  } finally {
    flights.delete(key);
  }
}

/** Average colour of a thumbnail: the tile shows it until the image arrives. */
export async function averageColor(image: Buffer) {
  const px = await createSharp(image)
    .resize(1, 1)
    .removeAlpha()
    .raw()
    .toBuffer();
  return `#${[px[0], px[1], px[2]]
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("")}`;
}

/** Embedded in HTML/JSON: no additional request is needed to show the preview. */
export async function createBlurDataURL(image: Buffer) {
  const tiny = await createSharp(image)
    .resize({ width: 10, height: 10, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 35 })
    .toBuffer();
  return `data:image/jpeg;base64,${tiny.toString("base64")}`;
}

export async function storeImagePlaceholder(
  mediaId: string,
  thumbnail: Buffer,
  tag: string,
) {
  try {
    const [color, blurDataURL] = await Promise.all([
      averageColor(thumbnail),
      createBlurDataURL(thumbnail),
    ]);
    await db
      .update(media)
      .set({
        metadata: sql`coalesce(${media.metadata}, '{}'::jsonb) || jsonb_build_object('color', ${color}::text, 'blurDataURL', ${blurDataURL}::text, 'placeholderTag', ${tag}::text)`,
      })
      .where(
        sql`${media.id} = ${mediaId} and coalesce(${media.blurStatus}::text, 'none') = ${tag}`,
      );
    return true;
  } catch (error) {
    logger.warn({ mediaId, error }, "could not store image placeholder");
    return false;
  }
}

const BLUR_TAGS = ["none", "pending", "approved", "rejected"];
const SUPERSEDED_BLUR_TAGS = ["none", "pending", "rejected"];

/**
 * Drops every derivative from before a blur was applied. The visible photo is
 * the approved copy; a signed URL for the unblurred file must 404 immediately,
 * not keep working until it expires.
 */
export async function dropSupersededDerivatives(mediaId: string) {
  const keys = SUPERSEDED_BLUR_TAGS.flatMap((tag) =>
    (["s", "t", "d"] as const).map((kind) => derivativeKey(mediaId, tag, kind)),
  );
  for (const key of keys) known.delete(key);
  await deleteFromS3Batch(keys);
}

/** Builds the grid and lightbox sizes of a photo that was just blurred. */
export async function publishApprovedDerivatives(
  mediaId: string,
  sourceKey: string,
  sourceBuffer?: Buffer,
) {
  await dropSupersededDerivatives(mediaId);
  const source = sourceBuffer ?? (await readObject(sourceKey));
  await ensureDerivative({
    mediaId,
    sourceKey,
    tag: "approved",
    kind: "t",
    sourceBuffer: source,
  });
  await Promise.all([
    ensureDerivative({
      mediaId,
      sourceKey,
      tag: "approved",
      kind: "d",
      sourceBuffer: source,
    }),
    ensureDerivative({
      mediaId,
      sourceKey: derivativeKey(mediaId, "approved", "t"),
      tag: "approved",
      kind: "s",
    }),
  ]);
}

/** Every derivative object a media item can have (all blur states). */
export function allDerivativeKeys(mediaId: string) {
  return BLUR_TAGS.flatMap((tag) =>
    (["s", "t", "d"] as const).map((kind) => derivativeKey(mediaId, tag, kind)),
  );
}

export type ProcessedImage = {
  thumbKey: string;
  color: string | null;
  blurDataURL: string | null;
  width: number | null;
  height: number | null;
  exif: ExifData | null;
};

/**
 * The one place an uploaded image is analysed: it decodes the original once,
 * stores the grid thumbnail (throws if the file is unreadable, so a broken
 * image can never become a photo), and reports dimensions, EXIF and colour.
 * Used by the web uploader and the public API alike.
 */
export async function processImage(options: {
  mediaId: string;
  buffer: Buffer;
  mimeType: string;
  tag?: string;
}): Promise<ProcessedImage> {
  const { mediaId, buffer, mimeType, tag = "none" } = options;
  const thumb = await timeMediaStep("thumbnail_md_encode", () =>
    withSlot(() => encodeDerivative(buffer, "t")),
  );
  // Build the grid thumbnail now from the decoded 720px copy. Otherwise the
  // first gallery visit must decode and upload one derivative per legacy photo.
  const small = await timeMediaStep("thumbnail_sm_encode", () =>
    withSlot(() => encodeDerivative(thumb.data, "s")),
  );
  const thumbKey = derivativeKey(mediaId, tag, "t");
  await timeMediaStep("thumbnail_puts", () =>
    Promise.all([
      uploadToS3(thumb.data, thumbKey, "image/jpeg"),
      uploadToS3(small.data, derivativeKey(mediaId, tag, "s"), "image/jpeg"),
    ]),
  );
  const [color, blurDataURL, meta, exif] = await Promise.all([
    averageColor(thumb.data).catch(() => null),
    createBlurDataURL(thumb.data).catch(() => null),
    createSharp(buffer, { failOn: "none" }).metadata(),
    extractExifData(buffer, mimeType).catch(() => null),
  ]);
  const rotated = (meta.orientation ?? 1) >= 5;
  return {
    thumbKey,
    color,
    blurDataURL,
    width: (rotated ? meta.height : meta.width) ?? null,
    height: (rotated ? meta.width : meta.height) ?? null,
    exif,
  };
}
