import "server-only";
import { eq, sql } from "drizzle-orm";
import { cleanString, toSafeJson } from "@/lib/json-safe";
import { isHeicData, UNSUPPORTED_IMAGE } from "@/lib/media-files";
import {
  assessMetadataQuality,
  persistedMetadataOverride,
} from "@/lib/metadata-quality";
import { auditLog } from "@/server/audit";
import { inBackground } from "@/server/background";
import { db } from "@/server/db";
import { type events, media } from "@/server/db/schema";
import { AppError, ensure } from "@/server/errors";
import { queueFaceScan } from "@/server/faces/indexing";
import { enqueueDerivatives } from "@/server/jobs/queues";
import { logger } from "@/server/logger";
import {
  ensureDerivatives,
  type ProcessedImage,
  processImage,
} from "@/server/media/derivatives";
import { type ExifData, mergeExif } from "@/server/media/exif";
import { derivativeKeys, posterKey } from "@/server/media/keys";
import { deleteObjects } from "@/server/media/storage";
import { readStoredVideoMetadata } from "@/server/media/video-metadata";
import { notify } from "@/server/slack/notify";

type Album = Pick<
  typeof events.$inferSelect,
  "id" | "eventDate" | "latitude" | "longitude"
>;

type Upload = {
  id: string;
  album: Album;
  uploadedById: string;
  /** Not the uploader when it's uploaded for someone else. */
  actorId: string;
  key: string;
  filename: string;
  mimeType: string;
  fileSize: number;
  /** What we made of the file, for images. */
  image?: ProcessedImage;
  /** What the browser knew about it. Its HEIC conversion drops metadata. */
  clientExif?: unknown;
  posterKey?: string | null;
  metadata?: Record<string, unknown>;
  globalAdminOnlyDelete?: boolean;
  apiKeyId?: string;
};

/** Takes back everything that was stored for an upload that didn't work out. */
export const discardUpload = (mediaId: string, key: string) =>
  deleteObjects([key, posterKey(mediaId), ...derivativeKeys(mediaId)]).catch(
    (error) => logger.error(`Discarding upload ${mediaId} failed`, error),
  );

export async function processUpload(mediaId: string, file: Buffer) {
  ensure(!isHeicData(file), UNSUPPORTED_IMAGE);
  return processImage(mediaId, file).catch((error) => {
    logger.warn(`Upload ${mediaId} can't be read`, error);
    throw new AppError(
      "We couldn't read this image. Re-export it as JPEG or PNG and try again.",
      422,
    );
  });
}

/** Turns a stored file into a photo, and starts everything that comes after. */
export async function saveUpload(upload: Upload) {
  const { id, album, image, mimeType } = upload;
  const clientExif = toSafeJson(upload.clientExif) as ExifData | undefined;
  const exif = mergeExif(
    clientExif,
    image?.exif,
    image && { width: image.width, height: image.height },
  );
  const uploadedAt = new Date();
  // Only what's in our database says anything about the album.
  const quality = assessMetadataQuality({ exif, uploadedAt, album });
  const [row] = await db
    .insert(media)
    .values({
      id,
      eventId: album.id,
      uploadedById: upload.uploadedById,
      s3Key: upload.key,
      s3Url: upload.key,
      thumbnailS3Key: image?.thumbKey ?? upload.posterKey ?? null,
      filename: cleanString(upload.filename),
      mimeType,
      fileSize: upload.fileSize,
      width: exif?.width ?? null,
      height: exif?.height ?? null,
      duration: exif?.duration ?? null,
      exifData: exif,
      takenAt: quality.takenAt,
      latitude: quality.latitude,
      longitude: quality.longitude,
      uploadedAt,
      globalAdminOnlyDelete: upload.globalAdminOnlyDelete,
      apiKeyId: upload.apiKeyId,
      metadata: {
        ...(toSafeJson(upload.metadata) as object | undefined),
        metadataQuality: quality.metadataQuality,
        ...(clientExif ? { clientExif } : {}),
        ...(image
          ? {
              color: image.color,
              blurDataURL: image.blurDataURL,
              placeholderTag: "none",
              gridDerivativesKey: image.thumbKey,
            }
          : {}),
      },
    })
    .returning()
    .catch((error) => {
      // 22 and 23 are about the data, so trying again can't help.
      const code = (error as { cause?: { code?: string } }).cause?.code ?? "";
      if (!/^2[23]/.test(code)) throw error;
      logger.error(`The metadata of upload ${id} can't be saved`, error);
      throw new AppError(
        "This photo's metadata couldn't be saved. Re-export it and try again.",
      );
    });

  inBackground("Processing an upload", async () => {
    if (mimeType.startsWith("video/")) await addVideoMetadata(id, upload.key);
    else if (!(await enqueueDerivatives(id))) {
      await ensureDerivatives(id, "none", upload.key);
    }
  });
  inBackground("Logging an upload", () =>
    auditLog(upload.actorId, "upload", "media", id, {
      eventId: album.id,
      filename: upload.filename,
      ...(upload.apiKeyId ? { metadata: upload.metadata } : {}),
    }),
  );
  inBackground("Looking for faces in an upload", () => queueFaceScan(id));
  notify.upload(id, upload.uploadedById);
  return row;
}

/** Videos show up right away. What's in them is read afterwards. */
async function addVideoMetadata(mediaId: string, key: string) {
  const found = await readStoredVideoMetadata(key);
  const current =
    found &&
    (await db.query.media.findFirst({
      where: eq(media.id, mediaId),
      with: {
        event: {
          columns: { eventDate: true, latitude: true, longitude: true },
        },
      },
    }));
  if (!current) return;
  const exif = mergeExif(current.exifData, found);
  const quality = assessMetadataQuality({
    exif,
    uploadedAt: current.uploadedAt,
    album: current.event,
    override: persistedMetadataOverride(current.metadata),
  });
  const metadataQuality = JSON.stringify(quality.metadataQuality);
  await db
    .update(media)
    .set({
      exifData: exif,
      width: found.width ?? current.width,
      height: found.height ?? current.height,
      duration: found.duration ?? current.duration,
      takenAt: quality.takenAt,
      latitude: quality.latitude,
      longitude: quality.longitude,
      metadata: sql`coalesce(${media.metadata}, '{}'::jsonb) || jsonb_build_object('metadataQuality', ${metadataQuality}::jsonb)`,
    })
    .where(eq(media.id, mediaId));
}
