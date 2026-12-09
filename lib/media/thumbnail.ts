import { logger } from "@/lib/logger";
import { allDerivativeKeys } from "@/lib/media/derivatives";
import {
  createSharp,
  MAX_BUFFERED_IMAGE_BYTES,
  withImageProcessingSlot,
} from "@/lib/media/image-processing";
import { deleteFromS3, deleteFromS3Batch } from "./s3";

/**
 * Image derivatives (grid thumbnail, display size) live in
 * lib/media/derivatives.ts. This module keeps the small helpers that remain:
 * the legacy video-poster key, blur tags, banners and deletion.
 */

/** Poster frame uploaded by the browser for videos. */
export function getThumbnailS3Key(mediaId: string) {
  return `media/${mediaId}/thumbnail.jpg`;
}

const DERIVATIVE_SOURCE_TAGS = ["none", "pending", "approved", "rejected"];

/** Keeps derivatives of an un-blurred and a blurred copy apart. */
export function getDerivativeSourceTag(blurStatus?: string | null) {
  const tag = (blurStatus ?? "none").toLowerCase().replace(/[^a-z0-9]/g, "");
  return DERIVATIVE_SOURCE_TAGS.includes(tag) ? tag : "none";
}

function mediaIdFromKey(s3Key: string) {
  const parts = s3Key.split("/");
  return parts.length >= 3 &&
    parts[0] === "media" &&
    /^[0-9a-f-]{36}$/i.test(parts[1])
    ? parts[1]
    : null;
}

export async function deleteMediaAndThumbnail(
  s3Key: string,
  thumbnailS3Key: string | null,
  relatedS3Keys: (string | null | undefined)[] = [],
): Promise<void> {
  await deleteFromS3(s3Key);
  const mediaId = mediaIdFromKey(s3Key);
  const derived = mediaId ? allDerivativeKeys(mediaId) : [];
  for (const key of new Set(
    [thumbnailS3Key, ...relatedS3Keys, ...derived].filter(
      (value): value is string => Boolean(value) && value !== s3Key,
    ),
  )) {
    try {
      await deleteFromS3(key);
    } catch (error) {
      logger.warn({ key, error }, "could not delete related object");
    }
  }
}

export async function processBanner(input: Buffer): Promise<Buffer> {
  if (input.length > MAX_BUFFERED_IMAGE_BYTES) {
    throw new Error("Banner source exceeds the server processing limit");
  }
  return await withImageProcessingSlot(() =>
    createSharp(input)
      .rotate()
      .resize(2000, null, { withoutEnlargement: true })
      .toFormat("jpeg", { quality: 80, mozjpeg: true })
      .toBuffer(),
  );
}

export async function deleteBatchMedia(
  mediaItems: {
    id: string;
    s3Key: string;
    thumbnailS3Key: string | null;
    originalS3Key?: string | null;
    originalThumbnailS3Key?: string | null;
    blurredS3Key?: string | null;
    blurredThumbnailS3Key?: string | null;
  }[],
): Promise<{
  successfulIds: string[];
  hasErrors: boolean;
}> {
  if (mediaItems.length === 0) {
    return { successfulIds: [], hasErrors: false };
  }
  const keysToDelete: string[] = [];
  const ids: string[] = [];
  for (const item of mediaItems) {
    keysToDelete.push(item.s3Key);
    for (const key of [
      item.thumbnailS3Key,
      item.originalS3Key,
      item.originalThumbnailS3Key,
      item.blurredS3Key,
      item.blurredThumbnailS3Key,
      getThumbnailS3Key(item.id),
      ...allDerivativeKeys(item.id),
    ]) {
      if (key && key !== item.s3Key) keysToDelete.push(key);
    }
    ids.push(item.id);
  }
  try {
    await deleteFromS3Batch(keysToDelete);
    return { successfulIds: ids, hasErrors: false };
  } catch (error) {
    logger.error("Batch delete failed:", error);
    return { successfulIds: [], hasErrors: true };
  }
}
