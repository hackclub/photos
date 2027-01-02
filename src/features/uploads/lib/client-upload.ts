import {
  abortMultipart,
  completeMultipart,
  getMultipartPresignedUrls,
  initiateMultipartUpload,
} from "@/features/uploads/actions";
import { logger } from "@/lib/client-logger";
import type { ExifData } from "@/server/media/exif";
import { decodeHeic, HeicInputError } from "./heic-client";
import { detectImageFormat, IMAGE_HEADER_BYTES } from "@/lib/image-format";
import { hasUnsupportedImageIdentity } from "@/server/media/validation";

export type UploadStatus =
  | "pending"
  | "preparing"
  | "uploading"
  | "processing"
  | "success"
  | "error"
  | "duplicate"
  | "cancelled";

export interface UploadFile {
  id: string;
  /** The file exactly as the user picked it. */
  file: File;
  /** Object URL for a local preview ("" when none is available). */
  preview: string;
  status: UploadStatus;
  /** performance.now() when it was done. */
  finishedAt?: number;
  error?: string;
  invalidImage?: boolean;
  abortController?: AbortController;
  eventId: string;
  eventSlug?: string;
  /** True while paused waiting for the network to come back. */
  waiting?: boolean;
  /** Set when a HEIC photo is being converted to JPEG. */
  converting?: boolean;
  kind: "image" | "video";
}
export const ALLOWED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/tiff",
];
export const ALLOWED_VIDEO_TYPES = [
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "video/x-msvideo",
  "video/x-matroska",
];
export const MAX_IMAGE_SIZE = 50 * 1024 * 1024;
export const MAX_VIDEO_SIZE = 5 * 1024 * 1024 * 1024;
export const MAX_CONCURRENT_UPLOADS = 40;
export const MAX_CONCURRENT_PROCESSING = 40;

export const MAX_UPLOAD_ATTEMPTS = 4;
const POSTER_MAX_SIZE = 720;
const STALL_TIMEOUT_MS = 60_000;

export class UploadError extends Error {
  retryable: boolean;
  status?: number;
  constructor(
    message: string,
    options: { retryable?: boolean; status?: number } = {},
  ) {
    super(message);
    this.name = "UploadError";
    this.retryable = options.retryable ?? false;
    this.status = options.status;
  }
}

export class InvalidImageFileError extends UploadError {}

export function isCancelledError(error: unknown) {
  return error instanceof Error && error.message === "Upload cancelled";
}

function isRetryableStatus(status: number) {
  return status === 408 || status === 429 || status >= 500;
}

/** Network failures and unknown errors are retried; permanent ones are not. */
export function isRetryableError(error: unknown) {
  if (isCancelledError(error)) return false;
  if (error instanceof UploadError) return error.retryable;
  return true;
}

/**
 * Server actions return `{ success: false, error }` instead of throwing.
 * Only the generic "Failed to ..." messages are transient; auth, validation
 * and quota errors will not get better on a retry.
 */
export function serverError(message: string | undefined, fallback: string) {
  const text = message || fallback;
  return new UploadError(text, { retryable: /^Failed to/i.test(text) });
}

export function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new Error("Upload cancelled"));
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error("Upload cancelled"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export function isOnline() {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

/** Resolves immediately when online, otherwise when the browser reconnects. */
export function waitForOnline(signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new Error("Upload cancelled"));
    if (isOnline()) return resolve();
    const cleanup = () => {
      window.removeEventListener("online", onOnline);
      signal?.removeEventListener("abort", onAbort);
    };
    const onOnline = () => {
      cleanup();
      resolve();
    };
    const onAbort = () => {
      cleanup();
      reject(new Error("Upload cancelled"));
    };
    window.addEventListener("online", onOnline);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/** Exponential backoff with jitter: ~0.5s, 1s, 2s, 4s ... capped at 8s. */
export function backoffDelay(attempt: number) {
  return Math.min(8000, 500 * 2 ** (attempt - 1)) + Math.random() * 400;
}

/**
 * Runs `fn` up to `attempts` times with backoff. Time spent offline does not
 * use up attempts; we simply wait for the connection to return.
 */
export async function withRetry<T>(
  fn: (attempt: number) => Promise<T>,
  options: {
    signal?: AbortSignal;
    attempts?: number;
    shouldRetry?: (error: unknown) => boolean;
    onWaiting?: (waiting: boolean) => void;
  } = {},
): Promise<T> {
  const {
    signal,
    attempts = MAX_UPLOAD_ATTEMPTS,
    shouldRetry = isRetryableError,
    onWaiting,
  } = options;
  let attempt = 1;
  for (;;) {
    if (!isOnline()) {
      onWaiting?.(true);
      try {
        await waitForOnline(signal);
      } finally {
        onWaiting?.(false);
      }
    }
    if (signal?.aborted) throw new Error("Upload cancelled");
    try {
      return await fn(attempt);
    } catch (error) {
      if (isCancelledError(error) || signal?.aborted) {
        throw new Error("Upload cancelled");
      }
      if (!shouldRetry(error)) throw error;
      // A failure while offline is the network's fault, not the file's.
      if (isOnline() && attempt >= attempts) throw error;
      if (isOnline()) attempt += 1;
      await sleep(backoffDelay(attempt - 1), signal);
    }
  }
}

function getConnectionProfile() {
  const nav = navigator as Navigator & {
    connection?: {
      downlink?: number;
    };
    deviceMemory?: number;
  };
  const connection = nav.connection;
  const lowEndDevice =
    (nav.deviceMemory !== undefined && nav.deviceMemory <= 3) ||
    (navigator.hardwareConcurrency || 4) <= 4;
  const fastNetwork = (connection?.downlink ?? 0) >= 40;
  const cores = navigator.hardwareConcurrency || 4;
  return { lowEndDevice, fastNetwork, cores };
}

export function getAdaptiveUploadLimits() {
  const { lowEndDevice, fastNetwork, cores } = getConnectionProfile();
  if (lowEndDevice) {
    return { maxUploads: 3, maxProcessing: 3 };
  }
  if (cores >= 4) {
    return fastNetwork && cores >= 8
      ? { maxUploads: 40, maxProcessing: 40 }
      : { maxUploads: 12, maxProcessing: 12 };
  }
  return { maxUploads: 6, maxProcessing: 6 };
}

function getAdaptiveMultipartSettings(fileSize: number) {
  const { lowEndDevice, fastNetwork, cores } = getConnectionProfile();
  if (lowEndDevice) {
    return { partSize: 16 * 1024 * 1024, concurrentParts: 3 };
  }
  if (cores >= 4) {
    return {
      partSize:
        fileSize > 1024 * 1024 * 1024 ? 64 * 1024 * 1024 : 32 * 1024 * 1024,
      concurrentParts: fastNetwork && cores >= 8 ? 24 : 12,
    };
  }
  return {
    partSize:
      fileSize > 1024 * 1024 * 1024 ? 32 * 1024 * 1024 : 16 * 1024 * 1024,
    concurrentParts: Math.min(8, Math.max(4, cores)),
  };
}

function putOnce(
  url: string,
  file: File | Blob,
  contentType: string,
  onProgress: (percent: number) => void,
  signal?: AbortSignal,
): Promise<string | null> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error("Upload cancelled"));
    const xhr = new XMLHttpRequest();
    let stallTimer: ReturnType<typeof setTimeout> | undefined;
    let done = false;
    const finish = (error?: Error, etag: string | null = null) => {
      if (done) return;
      done = true;
      clearTimeout(stallTimer);
      signal?.removeEventListener("abort", onAbort);
      if (error) reject(error);
      else resolve(etag);
    };
    const armStall = () => {
      clearTimeout(stallTimer);
      stallTimer = setTimeout(() => {
        xhr.abort();
        finish(new UploadError("Upload stalled", { retryable: true }));
      }, STALL_TIMEOUT_MS);
    };
    const onAbort = () => {
      xhr.abort();
      finish(new Error("Upload cancelled"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.onprogress = (e) => {
      armStall();
      if (e.lengthComputable) onProgress((e.loaded / e.total) * 100);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        const etag = xhr.getResponseHeader("ETag");
        finish(undefined, etag ? etag.replace(/"/g, "") : null);
      } else {
        finish(
          new UploadError(`Upload failed with status ${xhr.status}`, {
            retryable: isRetryableStatus(xhr.status),
            status: xhr.status,
          }),
        );
      }
    };
    xhr.onerror = () =>
      finish(new UploadError("Network error", { retryable: true }));
    xhr.onabort = () => finish(new Error("Upload cancelled"));
    armStall();
    xhr.send(file);
  });
}

/**
 * PUT a file or part to a presigned URL, retrying network errors and 5xx.
 * A 403 (usually an expired URL) is thrown with `status: 403` so the caller
 * can fetch a fresh URL and try again.
 */
export function uploadToPresignedUrl(
  url: string,
  file: File | Blob,
  contentType: string,
  onProgress: (percent: number) => void,
  signal?: AbortSignal,
): Promise<string | null> {
  return withRetry(() => putOnce(url, file, contentType, onProgress, signal), {
    signal,
  });
}
export async function uploadMultipartToS3(
  file: File,
  eventId: string,
  onProgress: (percent: number) => void,
  signal?: AbortSignal,
): Promise<{
  s3Key: string;
  thumbnailS3Key: string;
  thumbnailUploadUrl: string;
  mediaId: string;
}> {
  const init = await initiateMultipartUpload(
    eventId,
    file.name,
    file.type,
    file.size,
  );
  if (init.error || !init.success || !init.uploadId) {
    throw serverError(init.error, "Failed to initiate multipart upload");
  }
  const { uploadId, s3Key, thumbnailS3Key, thumbnailUploadUrl, mediaId } = init;
  try {
    const { partSize: PART_SIZE, concurrentParts: CONCURRENT_PARTS } =
      getAdaptiveMultipartSettings(file.size);
    const totalParts = Math.ceil(file.size / PART_SIZE);
    const parts: {
      ETag: string;
      PartNumber: number;
    }[] = [];
    const partNumbers = Array.from({ length: totalParts }, (_, i) => i + 1);
    const URL_BATCH_SIZE = 100;
    const partUrls: string[] = [];
    for (let i = 0; i < partNumbers.length; i += URL_BATCH_SIZE) {
      if (signal?.aborted) throw new Error("Upload cancelled");
      const batch = partNumbers.slice(i, i + URL_BATCH_SIZE);
      const result = await getMultipartPresignedUrls(s3Key, uploadId, batch);
      if (result.error || !result.urls) {
        throw serverError(result.error, "Failed to get part URLs");
      }
      partUrls.push(...result.urls);
    }
    let uploadedBytes = 0;
    const uploadPart = async (index: number) => {
      if (signal?.aborted) throw new Error("Upload cancelled");
      const partNumber = index + 1;
      const start = index * PART_SIZE;
      const end = Math.min(start + PART_SIZE, file.size);
      const chunk = file.slice(start, end);
      const url = partUrls[index];
      const etag = await uploadToPresignedUrl(
        url,
        chunk,
        file.type,
        (percent) => {},
        signal,
      );
      if (!etag) throw new Error(`Failed to get ETag for part ${partNumber}`);
      parts.push({ ETag: etag, PartNumber: partNumber });
      uploadedBytes += chunk.size;
      onProgress((uploadedBytes / file.size) * 100);
    };
    const queue = partNumbers.map((_, i) => i);
    const activeUploads = new Set<Promise<void>>();
    for (const index of queue) {
      if (signal?.aborted) throw new Error("Upload cancelled");
      const promise = uploadPart(index).then(() => {
        activeUploads.delete(promise);
      });
      activeUploads.add(promise);
      if (activeUploads.size >= CONCURRENT_PARTS) {
        await Promise.race(activeUploads);
      }
    }
    await Promise.all(activeUploads);
    parts.sort((a, b) => a.PartNumber - b.PartNumber);
    const complete = await completeMultipart(s3Key, uploadId, parts);
    if (complete.error) {
      throw serverError(complete.error, "Failed to complete multipart upload");
    }
    return { s3Key, thumbnailS3Key, thumbnailUploadUrl, mediaId };
  } catch (error) {
    try {
      await abortMultipart(s3Key, uploadId);
    } catch (e) {
      logger.error("Failed to abort multipart upload:", e);
    }
    throw error;
  }
}
/**
 * A single poster frame for a video: at most 720px on the long side, JPEG
 * q0.7. Never throws (except on cancel) and never loads the file into memory;
 * the video element streams from an object URL.
 */
export async function generateVideoPoster(
  file: File,
  signal?: AbortSignal,
): Promise<{ blob: Blob | null; width: number | null; height: number | null }> {
  const empty = { blob: null, width: null, height: null };
  const video = document.createElement("video");
  const url = URL.createObjectURL(file);
  try {
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    video.src = url;
    await waitForVideoEvent(video, "loadedmetadata", signal);
    const width = video.videoWidth || null;
    const height = video.videoHeight || null;
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    video.currentTime = duration > 2 ? 1 : duration / 2;
    await waitForVideoEvent(video, "seeked", signal);
    if (!width || !height) return empty;
    const scale = Math.min(1, POSTER_MAX_SIZE / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return { ...empty, width, height };
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, "image/jpeg", 0.7);
    });
    return { blob, width, height };
  } catch (error) {
    if (isCancelledError(error)) throw error;
    logger.warn("Video poster generation failed:", error);
    return empty;
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

function waitForVideoEvent(
  video: HTMLVideoElement,
  eventName: "loadedmetadata" | "seeked",
  signal?: AbortSignal,
) {
  return new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timeout);
      video.removeEventListener(eventName, onReady);
      video.removeEventListener("error", onError);
      signal?.removeEventListener("abort", onAbort);
    };
    const finish = (error?: Error) => {
      cleanup();
      if (error) reject(error);
      else resolve();
    };
    const onReady = () => finish();
    const onError = () =>
      finish(new Error(`Unable to read video ${eventName}`));
    const onAbort = () => finish(new Error("Upload cancelled"));
    const timeout = window.setTimeout(
      () => finish(new Error(`Video ${eventName} timed out`)),
      15_000,
    );
    video.addEventListener(eventName, onReady, { once: true });
    video.addEventListener("error", onError, { once: true });
    signal?.addEventListener("abort", onAbort, { once: true });
    if (signal?.aborted) onAbort();
  });
}

export async function generateVideoThumbnailFromUrl(
  src: string,
  signal?: AbortSignal,
): Promise<Blob | null> {
  const video = document.createElement("video");
  video.preload = "metadata";
  video.muted = true;
  video.playsInline = true;
  video.src = src;
  try {
    await waitForVideoEvent(video, "loadedmetadata", signal);
    const seekTo = Number.isFinite(video.duration)
      ? Math.min(1, Math.max(0, video.duration / 10))
      : 0;
    video.currentTime = seekTo;
    await waitForVideoEvent(video, "seeked", signal);
    if (signal?.aborted) throw new Error("Upload cancelled");
    return await drawThumbnail(
      video.videoWidth,
      video.videoHeight,
      (ctx, size) => {
        ctx.drawImage(video, 0, 0, size.width, size.height);
      },
    );
  } finally {
    video.removeAttribute("src");
    video.load();
  }
}

const THUMBNAIL_SIZE = 400;

async function drawThumbnail(
  sourceWidth: number,
  sourceHeight: number,
  draw: (
    ctx: CanvasRenderingContext2D,
    size: { width: number; height: number },
  ) => void,
): Promise<Blob | null> {
  if (!sourceWidth || !sourceHeight) return null;
  const canvas = document.createElement("canvas");
  canvas.width = THUMBNAIL_SIZE;
  canvas.height = THUMBNAIL_SIZE;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#111";
  ctx.fillRect(0, 0, THUMBNAIL_SIZE, THUMBNAIL_SIZE);
  const scale = Math.max(
    THUMBNAIL_SIZE / sourceWidth,
    THUMBNAIL_SIZE / sourceHeight,
  );
  const width = Math.ceil(sourceWidth * scale);
  const height = Math.ceil(sourceHeight * scale);
  ctx.save();
  ctx.translate((THUMBNAIL_SIZE - width) / 2, (THUMBNAIL_SIZE - height) / 2);
  draw(ctx, { width, height });
  ctx.restore();
  return await new Promise((resolve) => {
    canvas.toBlob(resolve, "image/jpeg", 0.76);
  });
}

function toJsonSafeExifValue(value: unknown): unknown {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? undefined : value.toISOString();
  }
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) {
    return value
      .map((item) => toJsonSafeExifValue(item))
      .filter((item) => item !== undefined);
  }
  if (value && typeof value === "object") {
    const safeObject: Record<string, unknown> = {};
    for (const [key, nestedValue] of Object.entries(value)) {
      const safeValue = toJsonSafeExifValue(nestedValue);
      if (safeValue !== undefined) safeObject[key] = safeValue;
    }
    return Object.keys(safeObject).length > 0 ? safeObject : undefined;
  }
  return value;
}

function toJsonSafeExif(exif: Record<string, unknown>) {
  const safeExif: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(exif)) {
    const safeValue = toJsonSafeExifValue(value);
    if (safeValue !== undefined) safeExif[key] = safeValue;
  }
  return safeExif;
}

export async function extractMetadata(file: File): Promise<{
  exifData: ExifData | null;
  width: number | null;
  height: number | null;
  takenAt: Date | null;
  duration?: number;
}> {
  if (file.type.startsWith("image/") || looksLikeHeic(file)) {
    try {
      const exifr = await import("exifr");
      const exif = await exifr.parse(file, {
        gps: true,
        mergeOutput: true,
        reviveValues: true,
      });
      if (exif) {
        const date =
          exif.DateTimeOriginal instanceof Date
            ? exif.DateTimeOriginal
            : exif.CreateDate instanceof Date
              ? exif.CreateDate
              : exif.ModifyDate instanceof Date
                ? exif.ModifyDate
                : null;
        const exifData: ExifData = {
          ...toJsonSafeExif(exif as Record<string, unknown>),
          make: exif.Make,
          model: exif.Model,
          lensModel: exif.LensModel,
          focalLength: exif.FocalLength,
          fNumber: exif.FNumber,
          iso: exif.ISO,
          exposureTime: exif.ExposureTime,
          flash: exif.Flash !== undefined ? exif.Flash > 0 : undefined,
          dateTimeOriginal: date?.toISOString(),
          gpsLatitude: exif.latitude,
          gpsLongitude: exif.longitude,
          width: exif.ImageWidth || exif.ExifImageWidth,
          height: exif.ImageHeight || exif.ExifImageHeight,
          orientation: exif.Orientation,
        };
        return {
          exifData,
          width: exifData.width ?? null,
          height: exifData.height ?? null,
          takenAt: date ?? new Date(file.lastModified),
        };
      }
    } catch (error) {
      logger.warn("Client metadata extraction failed:", error);
    }
  }
  return {
    exifData: null,
    width: null,
    height: null,
    takenAt: new Date(file.lastModified),
  };
}

const EXTENSION_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  tif: "image/tiff",
  tiff: "image/tiff",
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  avi: "video/x-msvideo",
  mkv: "video/x-matroska",
};

export function looksLikeHeic(file: Pick<File, "name" | "type">) {
  return hasUnsupportedImageIdentity(file);
}

/** Some browsers hand over files with an empty type; recover it by extension. */
export function withInferredType(file: File): File {
  if (file.type && file.type !== "application/octet-stream") return file;
  const ext = file.name.trimEnd().split(".").pop()?.toLowerCase() ?? "";
  const type = EXTENSION_MIME[ext];
  return type
    ? new File([file], file.name, { type, lastModified: file.lastModified })
    : file;
}

export async function inspectImageUpload(original: File, signal?: AbortSignal) {
  const header = await original.slice(0, IMAGE_HEADER_BYTES).arrayBuffer();
  if (signal?.aborted) throw new Error("Upload cancelled");
  const format = detectImageFormat(new Uint8Array(header));
  if (format === "heif") return { file: original, convert: true };

  if (format === null) {
    if (looksLikeHeic(original)) {
      throw new InvalidImageFileError(
        "This file isn’t a readable HEIC/HEIF image. Pick the original photo or export it as JPEG.",
      );
    }
    return { file: original, convert: false };
  }

  const type = `image/${format}`;
  if (type === original.type && !looksLikeHeic(original)) {
    return { file: original, convert: false };
  }
  const stem = original.name.trimEnd().replace(/\.[^.]+$/, "") || "photo";
  const extension = format === "jpeg" ? "jpg" : format;
  const file = new File([original], `${stem}.${extension}`, {
    type,
    lastModified: original.lastModified,
  });
  return { file, convert: false };
}

export function isSupportedUploadType(file: Pick<File, "name" | "type">) {
  return (
    looksLikeHeic(file) ||
    ALLOWED_IMAGE_TYPES.includes(file.type) ||
    ALLOWED_VIDEO_TYPES.includes(file.type)
  );
}

export type PreparedImage = {
  file: File;
  metadata: Awaited<ReturnType<typeof extractMetadata>>;
};

/**
 * HEIC/HEIF -> JPEG in the browser. EXIF is read from the original first
 * (the converted JPEG carries none), then the decoder is loaded lazily so it
 * costs nothing unless a HEIC photo is actually picked.
 */
export async function convertHeicToJpeg(
  original: File,
  signal?: AbortSignal,
): Promise<PreparedImage> {
  if (signal?.aborted) throw new Error("Upload cancelled");
  try {
    // Metadata must not block an otherwise readable photo indefinitely.
    let metadataTimer: ReturnType<typeof setTimeout> | undefined;
    const fallbackMetadata = {
      exifData: null,
      width: null,
      height: null,
      takenAt: new Date(original.lastModified),
    };
    const metadataJob = Promise.race([
      extractMetadata(original),
      new Promise<typeof fallbackMetadata>((resolve) => {
        metadataTimer = setTimeout(() => resolve(fallbackMetadata), 5000);
      }),
    ]).finally(() => clearTimeout(metadataTimer));
    const [metadata, { blob, width, height }] = await Promise.all([
      metadataJob,
      decodeHeic(original, signal),
    ]);
    if (signal?.aborted) throw new Error("Upload cancelled");
    const file = new File(
      [blob],
      `${original.name.trimEnd().replace(/\.[^.]+$/, "") || "photo"}.jpg`,
      { type: "image/jpeg", lastModified: original.lastModified },
    );
    const exifData = metadata.exifData
      ? {
          ...metadata.exifData,
          width,
          height,
          // Pixels are already upright after conversion.
          orientation: undefined,
        }
      : null;
    return {
      file,
      metadata: {
        exifData,
        width,
        height,
        takenAt: metadata.takenAt,
      },
    };
  } catch (error) {
    if (isCancelledError(error)) throw error;
    if (error instanceof HeicInputError)
      throw new InvalidImageFileError(error.message);
    logger.warn("HEIC conversion failed:", error);
    throw new UploadError(
      error instanceof Error && error.message.includes("timed out")
        ? error.message
        : "Couldn't read this HEIC photo. Retry, or export it as JPEG if it keeps failing.",
      { retryable: true },
    );
  }
}
