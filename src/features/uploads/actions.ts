"use server";
import { randomUUID } from "node:crypto";
import type { Readable } from "node:stream";
import {
  GetObjectCommand,
  HeadObjectCommand,
  NotFound,
} from "@aws-sdk/client-s3";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { after } from "next/server";
import { auditLog } from "@/server/audit";
import { getSession } from "@/server/auth/session";
import { db } from "@/server/db";
import { events, media } from "@/server/db/schema";
import { queueMediaForFaceIndexing } from "@/server/faces/indexing";
import { logger } from "@/server/logger";
import { toClientMedia } from "@/lib/client-media";
import { ensureDerivative, processImage } from "@/server/media/derivatives";
import type { ExifData } from "@/server/media/exif";
import {
  MAX_BUFFERED_IMAGE_BYTES,
  withFinalizeSlot,
  withVideoMetadataSlot,
} from "@/server/media/image-processing";
import { cleanString, stripJsonUnsafe } from "@/lib/json-safe";
import {
  assessMetadataQuality,
  type MetadataOverride,
  persistedMetadataOverride,
  validCoordinates,
} from "@/lib/metadata-quality";
import {
  abortMultipartUpload,
  completeMultipartUpload,
  createMultipartUpload,
  deleteFromS3,
  getSignedPartUrl,
  getSignedUploadUrl,
  S3_BUCKET_NAME,
  s3Client,
} from "@/server/media/storage";
import { getThumbnailS3Key } from "@/server/media/thumbnail";
import { recordMediaTiming, timeMediaStep } from "@/server/media/timing";
import {
  isUnsupportedImageBuffer,
  validateMediaFile,
} from "@/server/media/validation";
import { extractVideoMetadataFromS3Key } from "@/server/media/video-metadata";
import {
  forgetMultipartSession,
  getMultipartSession,
  markMultipartSessionCompleted,
  rememberMultipartSession,
} from "@/server/media/multipart-sessions";
import { can, getUserContext } from "@/server/auth/policy";
import { publicMedia } from "@/features/albums/public-data";
import { enqueueDerivatives } from "@/server/jobs/queues";
import { checkStorageLimit } from "@/server/media/quota";

const MEDIA_KEY_PATTERN = /^media\/([0-9a-f-]{36})\/[A-Za-z0-9._-]+$/i;
const UUID_PATTERN = /^[0-9a-f-]{36}$/i;
function getMediaIdFromKey(s3Key: string) {
  return MEDIA_KEY_PATTERN.exec(s3Key)?.[1] ?? null;
}

function safeFileExtension(filename: string) {
  const ext = filename.split(".").pop()?.toLowerCase() ?? "bin";
  return /^[a-z0-9]{1,12}$/.test(ext) ? ext : "bin";
}

async function streamToBuffer(stream: Readable) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of stream) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > MAX_BUFFERED_IMAGE_BYTES) {
      stream.destroy(
        new Error("Image source exceeds the server processing limit"),
      );
      throw new Error("Image source exceeds the server processing limit");
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks, size);
}

function hasExifValue(value: unknown) {
  return value !== undefined && value !== null && value !== "";
}

function mergeExifData(
  primary: ExifData | Record<string, unknown> | null | undefined,
  fallback: ExifData | Record<string, unknown> | null | undefined,
) {
  const merged: Record<string, unknown> = {};
  if (fallback) {
    for (const [key, value] of Object.entries(fallback)) {
      if (hasExifValue(value)) merged[key] = value;
    }
  }
  if (primary) {
    for (const [key, value] of Object.entries(primary)) {
      if (hasExifValue(value)) merged[key] = value;
    }
  }
  return Object.keys(merged).length > 0 ? merged : null;
}

async function objectExists(key: string) {
  try {
    await s3Client.send(
      new HeadObjectCommand({
        Bucket: S3_BUCKET_NAME,
        Key: key,
      }),
    );
    return true;
  } catch (error: any) {
    if (error instanceof NotFound || error?.$metadata?.httpStatusCode === 404) {
      return false;
    }
    throw error;
  }
}

async function inspectVideoUpload(key: string) {
  const response = await s3Client.send(
    new GetObjectCommand({
      Bucket: S3_BUCKET_NAME,
      Key: key,
      Range: "bytes=0-63",
    }),
  );
  if (!response.Body) throw new Error("S3 object had no body");
  const chunks: Uint8Array[] = [];
  let size = 0;
  const body = response.Body as AsyncIterable<Uint8Array> & {
    destroy?: (error?: Error) => void;
  };
  for await (const chunk of body) {
    size += chunk.length;
    if (size > 64) {
      body.destroy?.(new Error("S3 range response exceeded limit"));
      throw new Error("S3 range response exceeded limit");
    }
    chunks.push(chunk);
  }
  const total = /^bytes 0-\d+\/(\d+)$/.exec(response.ContentRange ?? "")?.[1];
  return {
    size: total === undefined ? null : Number(total),
    unsupported: isUnsupportedImageBuffer(Buffer.concat(chunks, size)),
  };
}

export async function getPresignedUrl(
  eventId: string,
  filename: string,
  fileType: string,
  fileSize: number,
) {
  try {
    const session = await getSession();
    const user = await getUserContext(session?.id);
    if (!user) {
      return { success: false, error: "Unauthorized" };
    }
    if (!UUID_PATTERN.test(eventId)) {
      return { success: false, error: "Invalid album ID" };
    }
    if (!(await can(user, "upload", "event", eventId))) {
      return {
        success: false,
        error: "Forbidden: You must be a participant or admin to upload",
      };
    }
    const validation = validateMediaFile({
      type: fileType,
      size: fileSize,
      name: filename,
    });
    if (!validation.valid) {
      return { success: false, error: validation.error };
    }
    const storageCheck = await checkStorageLimit(user.id, fileSize, user);
    if (!storageCheck.allowed) {
      const remainingGB = (
        (storageCheck.limit - storageCheck.currentUsage) /
        (1024 * 1024 * 1024)
      ).toFixed(2);
      return {
        success: false,
        error: `Storage limit exceeded (${remainingGB}GB remaining). Please upgrade for more storage!`,
      };
    }
    const mediaId = randomUUID();
    const fileExtension = safeFileExtension(filename);
    const s3Key = `media/${mediaId}/original.${fileExtension}`;
    const thumbnailS3Key = `media/${mediaId}/thumbnail.jpg`;
    const [uploadUrl, thumbnailUploadUrl] = await Promise.all([
      getSignedUploadUrl(s3Key, fileType),
      getSignedUploadUrl(thumbnailS3Key, "image/jpeg"),
    ]);
    return {
      success: true,
      mediaId,
      uploadUrl,
      thumbnailUploadUrl,
      s3Key,
      thumbnailS3Key,
    };
  } catch (error) {
    logger.error("Error generating presigned URL:", error);
    return { success: false, error: "Failed to generate upload URL" };
  }
}
export async function initiateMultipartUpload(
  eventId: string,
  filename: string,
  fileType: string,
  fileSize: number,
) {
  try {
    const session = await getSession();
    const user = await getUserContext(session?.id);
    if (!user) return { success: false, error: "Unauthorized" };
    if (!UUID_PATTERN.test(eventId)) {
      return { success: false, error: "Invalid album ID" };
    }
    if (!(await can(user, "upload", "event", eventId))) {
      return { success: false, error: "Forbidden" };
    }
    const validation = validateMediaFile({
      type: fileType,
      size: fileSize,
      name: filename,
    });
    if (!validation.valid) {
      return { success: false, error: validation.error };
    }
    const storageCheck = await checkStorageLimit(user.id, fileSize, user);
    if (!storageCheck.allowed) {
      return { success: false, error: "Storage limit exceeded" };
    }
    const mediaId = randomUUID();
    const fileExtension = safeFileExtension(filename);
    const s3Key = `media/${mediaId}/original.${fileExtension}`;
    const thumbnailS3Key = `media/${mediaId}/thumbnail.jpg`;
    const uploadId = await createMultipartUpload(s3Key, fileType);
    try {
      await rememberMultipartSession(s3Key, uploadId, user.id, eventId);
    } catch (error) {
      await abortMultipartUpload(s3Key, uploadId).catch(() => {});
      throw error;
    }
    const thumbnailUploadUrl = await getSignedUploadUrl(
      thumbnailS3Key,
      "image/jpeg",
    );
    return {
      success: true,
      mediaId,
      uploadId,
      s3Key,
      thumbnailS3Key,
      thumbnailUploadUrl,
    };
  } catch (error) {
    logger.error("Error initiating multipart upload:", error);
    return { success: false, error: "Failed to initiate upload" };
  }
}
export async function getMultipartPresignedUrls(
  s3Key: string,
  uploadId: string,
  partNumbers: number[],
) {
  try {
    const session = await getSession();
    const user = await getUserContext(session?.id);
    if (!user) return { success: false, error: "Unauthorized" };
    if (!getMediaIdFromKey(s3Key)) {
      return { success: false, error: "Invalid upload key" };
    }
    const uploadSession = await getMultipartSession(s3Key, uploadId, user.id);
    if (!uploadSession) {
      return { success: false, error: "Invalid upload session" };
    }
    if (!(await can(user, "upload", "event", uploadSession.eventId))) {
      return { success: false, error: "Forbidden" };
    }
    if (
      partNumbers.length === 0 ||
      partNumbers.length > 100 ||
      partNumbers.some(
        (partNumber) =>
          !Number.isInteger(partNumber) || partNumber < 1 || partNumber > 10000,
      )
    ) {
      return { success: false, error: "Invalid upload parts" };
    }
    const urls = await Promise.all(
      partNumbers.map((partNumber) =>
        getSignedPartUrl(s3Key, uploadId, partNumber),
      ),
    );
    return { success: true, urls };
  } catch (error) {
    logger.error("Error generating part URLs:", error);
    return { success: false, error: "Failed to generate part URLs" };
  }
}
export async function completeMultipart(
  s3Key: string,
  uploadId: string,
  parts: {
    ETag: string;
    PartNumber: number;
  }[],
) {
  try {
    const session = await getSession();
    const user = await getUserContext(session?.id);
    if (!user) return { success: false, error: "Unauthorized" };
    if (!getMediaIdFromKey(s3Key) || parts.length === 0) {
      return { success: false, error: "Invalid upload key" };
    }
    const uploadSession = await getMultipartSession(s3Key, uploadId, user.id);
    if (!uploadSession) {
      return { success: false, error: "Invalid upload session" };
    }
    if (!(await can(user, "upload", "event", uploadSession.eventId))) {
      return { success: false, error: "Forbidden" };
    }
    if (uploadSession.completedAt) return { success: true };
    try {
      await completeMultipartUpload(s3Key, uploadId, parts);
    } catch (error) {
      if (!(await objectExists(s3Key))) throw error;
    }
    await markMultipartSessionCompleted(s3Key, uploadId);
    return { success: true };
  } catch (error) {
    logger.error("Error completing multipart upload:", error);
    return { success: false, error: "Failed to complete upload" };
  }
}
export async function abortMultipart(s3Key: string, uploadId: string) {
  try {
    const session = await getSession();
    const user = await getUserContext(session?.id);
    if (!user) return { success: false, error: "Unauthorized" };
    if (!getMediaIdFromKey(s3Key)) {
      return { success: false, error: "Invalid upload key" };
    }
    const uploadSession = await getMultipartSession(s3Key, uploadId, user.id);
    if (!uploadSession) {
      return { success: false, error: "Invalid upload session" };
    }
    await abortMultipartUpload(s3Key, uploadId);
    await forgetMultipartSession(s3Key, uploadId);
    return { success: true };
  } catch (error) {
    logger.error("Error aborting multipart upload:", error);
    return { success: false, error: "Failed to abort upload" };
  }
}
export async function finalizeUpload(
  mediaId: string,
  eventId: string,
  data: {
    filename: string;
    fileSize: number;
    mimeType: string;
    width: number | null;
    height: number | null;
    takenAt: string | null;
    exifData: ExifData | null;
    s3Key: string;
    thumbnailS3Key: string | null;
    thumbnailFailed?: boolean;
    thumbnailError?: string | null;
  },
  skipRevalidation = false,
) {
  try {
    const session = await timeMediaStep("session", () => getSession());
    const user = await timeMediaStep("user_db", () =>
      getUserContext(session?.id),
    );
    if (!user) {
      return { success: false, error: "Unauthorized" };
    }
    if (!UUID_PATTERN.test(eventId) || !UUID_PATTERN.test(mediaId)) {
      return { success: false, error: "Invalid upload identity" };
    }
    if (
      !(await timeMediaStep("upload_access", () =>
        can(user, "upload", "event", eventId),
      ))
    ) {
      return { success: false, error: "Forbidden" };
    }
    const validation = validateMediaFile({
      type: data.mimeType,
      size: data.fileSize,
      name: data.filename,
    });
    if (!validation.valid) {
      return { success: false, error: validation.error };
    }
    if (getMediaIdFromKey(data.s3Key) !== mediaId) {
      return { success: false, error: "Invalid upload key" };
    }
    const eventRow = await timeMediaStep("album_db", () =>
      db.query.events.findFirst({
        where: eq(events.id, eventId),
        columns: {
          id: true,
          name: true,
          slug: true,
          visibility: true,
          eventDate: true,
          latitude: true,
          longitude: true,
        },
      }),
    );
    if (!eventRow) return { success: false, error: "Album not found" };
    const asItem = (row: typeof media.$inferSelect) =>
      toClientMedia({
        ...row,
        event: eventRow,
        uploadedBy: {
          id: user.id,
          handle: session?.handle ?? null,
          preferredName: session?.name ?? null,
          slackId: user.slackId,
        },
        canDelete: true,
      });
    // Finalizing twice (retry, double submit) must be harmless.
    const already = await timeMediaStep("existing_media_db", () =>
      db.query.media.findFirst({ where: eq(media.id, mediaId) }),
    );
    if (already) {
      if (already.eventId !== eventId || already.uploadedById !== user.id) {
        return { success: false, error: "Invalid upload identity" };
      }
      return {
        success: true,
        media: publicMedia(already),
        item: asItem(already),
      };
    }
    if (
      data.thumbnailS3Key &&
      getMediaIdFromKey(data.thumbnailS3Key) !== mediaId
    ) {
      return { success: false, error: "Invalid thumbnail key" };
    }
    if (data.thumbnailFailed) {
      logger.warn(
        {
          mediaId,
          eventId,
          reason: data.thumbnailError,
          mimeType: data.mimeType,
        },
        "Client thumbnail generation failed; falling back to server processing",
      );
    }
    let realFileSize = data.fileSize;
    let serverExifData: Record<string, unknown> | null = null;
    let thumbnailS3Key = data.thumbnailS3Key;
    let placeholderColor: string | null = null;
    let placeholderBlur: string | null = null;
    const canonicalThumbnailS3Key = getThumbnailS3Key(mediaId);
    const isImage = data.mimeType.startsWith("image/");
    const rejectUnsupportedUpload = async () => {
      await deleteFromS3(data.s3Key).catch((deleteError) => {
        logger.error("Failed to delete rejected image upload:", deleteError);
      });
      for (const thumbnailKey of new Set(
        [data.thumbnailS3Key, canonicalThumbnailS3Key].filter(
          (key): key is string => Boolean(key),
        ),
      )) {
        await deleteFromS3(thumbnailKey).catch(() => {});
      }
      return "Unsupported image format. Convert the file to JPEG before uploading.";
    };
    const validateStoredSize = async () => {
      if (realFileSize > data.fileSize + 1024 * 1024) {
        return "Uploaded file size mismatch";
      }
      const storageCheck = await timeMediaStep("quota", () =>
        checkStorageLimit(user.id, realFileSize, user),
      );
      if (!storageCheck.allowed) {
        await deleteFromS3(data.s3Key).catch((deleteError) => {
          logger.error("Failed to delete over-quota upload:", deleteError);
        });
        if (data.thumbnailS3Key) {
          await deleteFromS3(data.thumbnailS3Key).catch((deleteError) => {
            logger.error("Failed to delete over-quota thumbnail:", deleteError);
          });
        }
        return "Storage limit exceeded";
      }
      return null;
    };
    try {
      if (isImage) {
        const queuedAt = performance.now();
        const error = await timeMediaStep("image_work", () =>
          withFinalizeSlot(async () => {
            recordMediaTiming("finalize_slot_wait", queuedAt);
            // GET supplies both size and bytes. Check quota before consuming
            // the body, while holding the existing buffering/processing slot.
            const file = await timeMediaStep("original_get_headers", () =>
              s3Client.send(
                new GetObjectCommand({
                  Bucket: S3_BUCKET_NAME,
                  Key: data.s3Key,
                }),
              ),
            );
            const body = file.Body as Readable | undefined;
            if (!body) throw new Error("S3 object had no body");
            let originalBuffer: Buffer;
            try {
              realFileSize = file.ContentLength ?? data.fileSize;
              const invalidSize = await validateStoredSize();
              if (invalidSize) return invalidSize;
              originalBuffer = await timeMediaStep("original_download", () =>
                streamToBuffer(body),
              );
            } finally {
              if (!body.readableEnded) body.destroy();
            }
            if (isUnsupportedImageBuffer(originalBuffer)) {
              return rejectUnsupportedUpload();
            }
            try {
              const processed = await processImage({
                mediaId,
                buffer: originalBuffer,
                mimeType: data.mimeType,
              });
              thumbnailS3Key = processed.thumbKey;
              placeholderColor = processed.color;
              placeholderBlur = processed.blurDataURL;
              serverExifData = mergeExifData(
                {
                  ...(processed.exif ?? {}),
                  width: processed.width ?? undefined,
                  height: processed.height ?? undefined,
                },
                null,
              );
            } catch (e) {
              logger.error("Failed to process image server-side:", e);
              await deleteFromS3(data.s3Key).catch(() => {});
              return "We couldn't read this image. Re-export it as JPEG or PNG and try again.";
            }
            return null;
          }),
        );
        if (error) return { success: false, error };
      } else {
        const inspection = await timeMediaStep("original_sniff", () =>
          inspectVideoUpload(data.s3Key),
        );
        if (inspection.unsupported) {
          return { success: false, error: await rejectUnsupportedUpload() };
        }
        realFileSize =
          inspection.size ??
          (
            await timeMediaStep("original_head", () =>
              s3Client.send(
                new HeadObjectCommand({
                  Bucket: S3_BUCKET_NAME,
                  Key: data.s3Key,
                }),
              ),
            )
          ).ContentLength ??
          data.fileSize;
        const invalidSize = await validateStoredSize();
        if (invalidSize) return { success: false, error: invalidSize };
        const poster = data.thumbnailS3Key ?? canonicalThumbnailS3Key;
        thumbnailS3Key = await timeMediaStep("poster_head", async () => {
          if (await objectExists(poster)) return poster;
          if (
            poster !== canonicalThumbnailS3Key &&
            (await objectExists(canonicalThumbnailS3Key))
          ) {
            return canonicalThumbnailS3Key;
          }
          return null;
        });
      }
    } catch (error) {
      logger.error("Failed to verify S3 object:", error);
      return {
        success: false,
        error: "Upload verification failed: File not found in storage",
      };
    }
    // Browser-supplied metadata is untrusted and can contain NUL characters,
    // which Postgres refuses to store.
    const clientExif = stripJsonUnsafe(data.exifData);
    const finalExifData = stripJsonUnsafe(
      mergeExifData(serverExifData, clientExif),
    );
    const uploadedAt = new Date();
    // Album context is authoritative server data, not client EXIF/metadata.
    // Client EXIF can be the only original-camera metadata after HEIC conversion.
    // It is a candidate, never an override of the server's quality policy.
    const quality = assessMetadataQuality({
      exif: finalExifData,
      uploadedAt,
      album: eventRow,
    });
    const [insertedMedia] = await timeMediaStep("media_insert", async () =>
      db
        .insert(media)
        .values({
          id: mediaId,
          eventId,
          uploadedById: user.id,
          s3Key: data.s3Key,
          s3Url: data.s3Key,
          thumbnailS3Key: thumbnailS3Key,
          filename: cleanString(data.filename),
          mimeType: data.mimeType,
          fileSize: realFileSize,
          exifData: finalExifData,
          width: (finalExifData?.width as number | undefined) || data.width,
          height: (finalExifData?.height as number | undefined) || data.height,
          duration: (finalExifData?.duration as number | undefined) ?? null,
          latitude: quality.latitude,
          longitude: quality.longitude,
          takenAt: quality.takenAt,
          uploadedAt,
          metadata: {
            ...(placeholderColor ? { color: placeholderColor } : {}),
            blurDataURL: placeholderBlur,
            placeholderTag: "none",
            ...(isImage ? { gridDerivativesKey: thumbnailS3Key } : {}),
            metadataQuality: quality.metadataQuality,
            clientExif,
            clientTakenAt: data.takenAt,
          },
        })
        .returning(),
    );
    after(async () => {
      // Heavy, non-blocking work happens after the upload is already visible.
      if (data.mimeType.startsWith("image/")) {
        const queued = await enqueueDerivatives({ mediaId });
        if (!queued) {
          await ensureDerivative({
            mediaId,
            sourceKey: data.s3Key,
            tag: "none",
            kind: "d",
          }).catch((error) => {
            logger.error({ mediaId, error }, "display derivative failed");
          });
        }
      } else if (data.mimeType.startsWith("video/")) {
        await enrichVideoMetadata(mediaId, data.s3Key);
      }
      await auditLog(user.id, "upload", "media", insertedMedia.id, {
        eventId,
        filename: data.filename,
      }).catch((error) => {
        logger.error("Failed to write upload audit log:", error);
      });
      await queueMediaForFaceIndexing(insertedMedia.id).catch((error) => {
        logger.error("Failed to queue face indexing:", error);
      });
      try {
        const { notifyUploadForFeed } = await import(
          "@/server/slack/notifications"
        );
        await notifyUploadForFeed(insertedMedia.id).catch((error) => {
          logger.error("Failed to enqueue Slack feed notification:", error);
        });
      } catch (error) {
        logger.error("Failed to load Slack feed notification:", error);
      }
    });
    if (!skipRevalidation) {
      try {
        const { revalidatePath } = await import("next/cache");
        revalidatePath(`/events/${eventId}`);
      } catch (e) {
        logger.error("Revalidation failed", e);
      }
    }
    return {
      success: true,
      media: publicMedia(insertedMedia),
      item: asItem(insertedMedia),
    };
  } catch (error) {
    logger.error("Error finalizing upload:", error);
    // Postgres data (22xxx) and integrity (23xxx) errors are about this file,
    // not a hiccup: retrying cannot help, so say what is wrong instead of the
    // generic retryable "Failed to ..." message.
    const code = (error as { cause?: { code?: string } })?.cause?.code ?? "";
    if (/^2[23]/.test(code)) {
      return {
        success: false,
        error:
          "This photo's metadata couldn't be saved. Re-export it and try again.",
      };
    }
    return { success: false, error: "Failed to finalize upload" };
  }
}

/** Reads container metadata for a video after the upload is already visible. */
async function enrichVideoMetadata(mediaId: string, s3Key: string) {
  try {
    const info = await withVideoMetadataSlot(() =>
      extractVideoMetadataFromS3Key(s3Key),
    );
    if (!info) return;
    const exif: Record<string, unknown> = {
      width: info.width ?? undefined,
      height: info.height ?? undefined,
      dateTimeOriginal: info.creationTime,
      duration: info.duration,
      make: info.make,
      model: info.model,
      gpsLatitude: info.latitude,
      gpsLongitude: info.longitude,
      codecName: info.codecName,
      codecLongName: info.codecLongName,
      pixelFormat: info.pixelFormat,
      rotation: info.rotation,
      frameRate: info.frameRate,
      formatName: info.formatName,
      formatLongName: info.formatLongName,
      ...(info.formatTags ? { formatTags: info.formatTags } : {}),
      ...(info.streamTags ? { streamTags: info.streamTags } : {}),
    };
    const current = await db.query.media.findFirst({
      where: eq(media.id, mediaId),
      with: { event: true },
    });
    if (!current) return;
    const quality = assessMetadataQuality({
      exif,
      uploadedAt: current.uploadedAt,
      album: current.event,
      override: persistedMetadataOverride(current.metadata),
    });
    await db
      .update(media)
      .set({
        exifData: mergeExifData(
          exif,
          current.exifData as Record<string, unknown> | null,
        ),
        width: info.width ?? undefined,
        height: info.height ?? undefined,
        duration: info.duration ?? undefined,
        latitude: quality.latitude,
        longitude: quality.longitude,
        takenAt: quality.takenAt,
        metadata: {
          ...(current.metadata as Record<string, unknown> | null),
          metadataQuality: quality.metadataQuality,
        },
      })
      // Do not race a review action: it changes metadata atomically.
      .where(
        and(
          eq(media.id, mediaId),
          current.metadata == null
            ? isNull(media.metadata)
            : eq(media.metadata, current.metadata),
        ),
      );
  } catch (error) {
    logger.error({ mediaId, error }, "video metadata extraction failed");
  }
}

/**
 * Explicit review, never inferred from upload JSON. {} resets to automatic.
 * Raw EXIF remains untouched; only effective columns and provenance change.
 */
export async function reviewMediaMetadata(
  mediaId: string,
  value: MetadataOverride,
) {
  try {
    const session = await getSession();
    const user = await getUserContext(session?.id);
    if (!user || user.isBanned)
      return { success: false, error: "Unauthorized" };
    if (!UUID_PATTERN.test(mediaId))
      return { success: false, error: "Invalid media ID" };
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return { success: false, error: "Invalid metadata override" };
    }
    // Reconstruct rather than persist arbitrary action input.
    const override: MetadataOverride = {};
    if (value.date !== undefined) {
      if (value.date === "keep-original") override.date = value.date;
      else if (
        value.date &&
        typeof value.date === "object" &&
        typeof value.date.value === "string" &&
        Number.isFinite(new Date(value.date.value).getTime())
      ) {
        override.date = { value: new Date(value.date.value).toISOString() };
      } else return { success: false, error: "Invalid capture date" };
    }
    if (value.location !== undefined) {
      if (value.location === "keep-original" || value.location === "exclude") {
        override.location = value.location;
      } else if (
        value.location &&
        typeof value.location === "object" &&
        validCoordinates(value.location.latitude, value.location.longitude)
      ) {
        override.location = {
          latitude: value.location.latitude,
          longitude: value.location.longitude,
        };
      } else return { success: false, error: "Invalid coordinates" };
    }
    const current = await db.query.media.findFirst({
      where: eq(media.id, mediaId),
      with: { event: true },
    });
    if (!current) return { success: false, error: "Media not found" };
    const isOwner = current.uploadedById === user.id;
    if (
      !(
        user.isGlobalAdmin ||
        (isOwner &&
          !current.globalAdminOnlyDelete &&
          (await can(user, "view", "media", current))) ||
        (!current.globalAdminOnlyDelete &&
          (await can(user, "manage", "event", current.eventId)))
      )
    ) {
      return { success: false, error: "Forbidden" };
    }
    const quality = assessMetadataQuality({
      exif: current.exifData as Record<string, unknown> | null,
      uploadedAt: current.uploadedAt,
      album: current.event,
      override,
    });
    const [updated] = await db
      .update(media)
      .set({
        takenAt: quality.takenAt,
        latitude: quality.latitude,
        longitude: quality.longitude,
        metadata: {
          ...(current.metadata as Record<string, unknown> | null),
          metadataQuality: quality.metadataQuality,
          metadataQualityReview: {
            userId: user.id,
            reviewedAt: new Date().toISOString(),
          },
        },
      })
      .where(
        and(
          eq(media.id, mediaId),
          current.metadata == null
            ? isNull(media.metadata)
            : eq(media.metadata, current.metadata),
        ),
      )
      .returning({ id: media.id });
    if (!updated)
      return { success: false, error: "Metadata changed; please retry review" };
    await auditLog(user.id, "update", "media", mediaId, {
      metadataOverride: override,
    }).catch((error) =>
      logger.error({ mediaId, error }, "metadata review audit failed"),
    );
    const { revalidatePath } = await import("next/cache");
    revalidatePath(`/events/${current.event.slug}`);
    return { success: true, metadataQuality: quality.metadataQuality };
  } catch (error) {
    logger.error({ mediaId, error }, "metadata review failed");
    return { success: false, error: "Could not apply metadata review" };
  }
}

/**
 * Which of these files already exist in the album? Matches on filename and
 * size, so re-importing the same camera roll skips what is already there.
 */
export async function checkDuplicateUploads(
  eventId: string,
  files: { name: string; size: number }[],
): Promise<{ duplicates: number[] }> {
  const session = await getSession();
  const user = await getUserContext(session?.id);
  if (!user || !UUID_PATTERN.test(eventId) || files.length === 0) {
    return { duplicates: [] };
  }
  if (!(await can(user, "upload", "event", eventId))) return { duplicates: [] };
  const names = [...new Set(files.slice(0, 2000).map((file) => file.name))];
  const rows = await db
    .select({ filename: media.filename, size: media.fileSize })
    .from(media)
    .where(and(eq(media.eventId, eventId), inArray(media.filename, names)));
  const known = new Set(rows.map((row) => `${row.filename}:${row.size}`));
  return {
    duplicates: files
      .slice(0, 2000)
      .map((file, index) =>
        known.has(`${file.name}:${file.size}`) ? index : -1,
      )
      .filter((index) => index >= 0),
  };
}
