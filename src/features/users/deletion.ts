import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { forgetViewer } from "@/server/auth/viewer";
import { db } from "@/server/db";
import {
  apiKeys,
  appSessions,
  commentLikes,
  dataExports,
  eventFaceIndexes,
  events,
  faceBlurSubscriptions,
  facePrivacyPreferences,
  faceScans,
  media,
  mediaLikes,
  series,
  users,
} from "@/server/db/schema";
import { vision } from "@/server/faces/vision-client";
import { logger } from "@/server/logger";
import { removeMedia, storedFiles } from "@/server/media/remove";
import { deleteObject } from "@/server/media/storage";
import { removeExport } from "./export";

/** Takes away biometric data. It never outlives the account it belongs to. */
export async function deleteFaceData(
  tx: Pick<typeof db, "delete">,
  userId: string,
) {
  await tx
    .delete(faceBlurSubscriptions)
    .where(eq(faceBlurSubscriptions.userId, userId));
  await tx.delete(faceScans).where(eq(faceScans.userId, userId));
  await tx
    .delete(facePrivacyPreferences)
    .where(eq(facePrivacyPreferences.userId, userId));
}

export async function deleteUploads(userId: string) {
  const uploads = await db.query.media.findMany({
    where: eq(media.uploadedById, userId),
    columns: storedFiles,
  });
  return removeMedia(uploads);
}

export async function deleteExports(userId: string) {
  const exports = await db.query.dataExports.findMany({
    where: eq(dataExports.userId, userId),
  });
  for (const item of exports) await removeExport(item);
}

async function deleteAlbums(userId: string) {
  const mine = eq(events.createdById, userId);
  const albumIds = db.select({ id: events.id }).from(events).where(mine);
  const photos = await db.query.media.findMany({
    where: inArray(media.eventId, albumIds),
    columns: storedFiles,
  });
  if (!(await removeMedia(photos, { rebuildFaces: false }))) return false;
  const galleries = await db
    .select({ id: eventFaceIndexes.galleryId })
    .from(eventFaceIndexes)
    .where(
      and(
        inArray(eventFaceIndexes.eventId, albumIds),
        isNotNull(eventFaceIndexes.galleryId),
      ),
    );
  for (const { id } of galleries) if (id) await vision.deleteGallery(id);

  const banners = await Promise.all([
    db.query.events.findMany({ where: mine, columns: { bannerS3Key: true } }),
    db.query.series.findMany({
      where: eq(series.createdById, userId),
      columns: { bannerS3Key: true },
    }),
  ]);
  for (const { bannerS3Key } of banners.flat()) {
    if (bannerS3Key) await deleteObject(bannerS3Key);
  }
  await db.delete(events).where(mine);
  await db.delete(series).where(eq(series.createdById, userId));
  return true;
}

/**
 * Deletes someone for good. Files go first, so if storage fails the account is
 * still there to try again with. True when it's all gone.
 */
export async function deleteUserContent(userId: string) {
  try {
    if (!(await deleteAlbums(userId))) return false;
    if (!(await deleteUploads(userId))) return false;
    await deleteExports(userId);
  } catch (error) {
    logger.error(`Deleting everything of ${userId} failed`, error);
    return false;
  }
  await db.transaction(async (tx) => {
    await tx.delete(mediaLikes).where(eq(mediaLikes.userId, userId));
    await tx.delete(commentLikes).where(eq(commentLikes.userId, userId));
    await deleteFaceData(tx, userId);
    await tx.delete(appSessions).where(eq(appSessions.userId, userId));
    await tx
      .update(apiKeys)
      .set({ isRevoked: true })
      .where(eq(apiKeys.userId, userId));
    // The row stays, because comments and logs still point at it.
    const gone = `deleted-${userId}`;
    await tx
      .update(users)
      .set({
        name: "Deleted User",
        preferredName: null,
        email: `${gone}@deleted.hackclub.com`,
        hackclubId: gone,
        handle: gone,
        bio: null,
        socialLinks: null,
        slackId: null,
        hcaAccessToken: null,
        hcaRefreshToken: null,
        isGlobalAdmin: false,
        isBanned: false,
        deletedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));
  });
  forgetViewer(userId);
  return true;
}
