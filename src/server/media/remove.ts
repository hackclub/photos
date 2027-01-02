import { inArray } from "drizzle-orm";
import { db } from "@/server/db";
import { media } from "@/server/db/schema";
import { rebuildEventFaceIndex } from "@/server/faces/indexing";
import { logger } from "@/server/logger";
import { derivativeKeys, posterKey } from "./keys";
import { deleteObjects } from "./storage";

/** Load at least these columns before removing a photo. */
export const storedFiles = {
  id: true,
  eventId: true,
  s3Key: true,
  thumbnailS3Key: true,
  originalS3Key: true,
  originalThumbnailS3Key: true,
  blurredS3Key: true,
  blurredThumbnailS3Key: true,
} as const;

type StoredMedia = Pick<typeof media.$inferSelect, keyof typeof storedFiles>;

const filesOf = (item: StoredMedia) =>
  [
    item.s3Key,
    item.thumbnailS3Key,
    item.originalS3Key,
    item.originalThumbnailS3Key,
    item.blurredS3Key,
    item.blurredThumbnailS3Key,
    posterKey(item.id),
    ...derivativeKeys(item.id),
  ].filter((key) => key !== null);

/** The files go first: a row without files can be removed again, a file without a row can't. */
export async function deleteMediaFiles(items: StoredMedia[]) {
  if (items.length === 0) return true;
  try {
    await deleteObjects([...new Set(items.flatMap(filesOf))]);
    return true;
  } catch (error) {
    logger.error("Deleting photos from storage failed", error);
    return false;
  }
}

/** Removes photos everywhere. False when storage refused, and nothing changed. */
export async function removeMedia(
  items: StoredMedia[],
  { rebuildFaces = true } = {},
) {
  if (items.length === 0) return true;
  if (!(await deleteMediaFiles(items))) return false;
  await db.delete(media).where(
    inArray(
      media.id,
      items.map((item) => item.id),
    ),
  );
  if (rebuildFaces) {
    await rebuildIndexes(items.map((item) => item.eventId));
  }
  return true;
}

/** A failure here mustn't undo the deletion. */
async function rebuildIndexes(eventIds: string[]) {
  for (const eventId of new Set(eventIds)) {
    await rebuildEventFaceIndex(eventId).catch((error) =>
      logger.error("Rebuilding a face index after a deletion failed", error),
    );
  }
}
