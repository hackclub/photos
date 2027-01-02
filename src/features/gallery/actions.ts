"use server";

import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { id, ids, publicAction, userAction } from "@/server/action";
import { auditLog } from "@/server/audit";
import {
  canDeleteMedia,
  canManageEvent,
  eventAccess,
} from "@/server/auth/permissions";
import { db } from "@/server/db";
import { media, reports } from "@/server/db/schema";
import { ensure } from "@/server/errors";
import { visibleMedia } from "@/server/media/access";
import { openImage } from "@/server/media/images";
import { posterKey } from "@/server/media/keys";
import { removeMedia, storedFiles } from "@/server/media/remove";
import { getObject, headObject, readBody } from "@/server/media/storage";
import { refreshPages } from "@/server/revalidate";

const MAX_POSTER_BYTES = 5 * 1024 * 1024;

export const deleteMedia = userAction(
  "Failed to delete media",
  [ids(500).min(1)],
  async (viewer, mediaIds) => {
    const items = await db.query.media.findMany({
      where: inArray(media.id, mediaIds),
      columns: {
        ...storedFiles,
        uploadedById: true,
        globalAdminOnlyDelete: true,
      },
      with: { event: { columns: eventAccess } },
    });
    ensure(items.length, "Media not found");
    const mine = items.filter((item) => canDeleteMedia(viewer, item));
    ensure(mine.length, "Forbidden");
    ensure(await removeMedia(mine), "Storage didn't delete them. Try again.");
    const deletedIds = mine.map((item) => item.id);
    await auditLog(viewer.id, "delete", "media", deletedIds[0], {
      count: deletedIds.length,
      ids: deletedIds,
    });
    refreshPages();
    return { deletedIds, skipped: items.length - mine.length };
  },
);

export const updateCaption = userAction(
  "Failed to update caption",
  [id, z.string().trim().max(2000)],
  async (viewer, mediaId, caption) => {
    const item = await visibleMedia(viewer, mediaId);
    ensure(
      item.uploadedById === viewer.id || canManageEvent(viewer, item.event),
      "Forbidden",
    );
    await db
      .update(media)
      .set({ caption: caption || null })
      .where(eq(media.id, mediaId));
    await auditLog(viewer.id, "update", "media", mediaId, {
      action: "update_caption",
    });
  },
);

export const getDownloadUrl = publicAction(
  "Failed to get download URL",
  [id],
  async (viewer, mediaId) => {
    await visibleMedia(viewer, mediaId);
    if (viewer) await auditLog(viewer.id, "download", "media", mediaId);
    return { url: `/media/${mediaId}?download=true` };
  },
);

/** A browser just stored a still of this video. Checks it before using it. */
export const savePoster = userAction(
  "Failed to save the video's picture",
  [id],
  async (viewer, mediaId) => {
    const item = await visibleMedia(viewer, mediaId);
    if (item.thumbnailS3Key) return;
    ensure(item.mimeType.startsWith("video/"), "That's not a video");
    const key = posterKey(mediaId);
    ensure((await headObject(key))?.size, "Thumbnail not uploaded yet");
    const image = await readBody((await getObject(key)).Body, MAX_POSTER_BYTES);
    const { format } = await openImage(image).metadata();
    ensure(format === "jpeg", "Invalid thumbnail format");
    await db
      .update(media)
      .set({ thumbnailS3Key: key })
      .where(eq(media.id, mediaId));
  },
);

export const createReport = userAction(
  "Failed to submit report",
  [
    id,
    z
      .string()
      .trim()
      .min(1, "Reason is required")
      .max(2000, "Reason is too long"),
  ],
  async (viewer, mediaId, reason) => {
    await visibleMedia(viewer, mediaId);
    const [report] = await db
      .insert(reports)
      .values({ mediaId, reporterId: viewer.id, reason })
      .returning({ id: reports.id });
    await auditLog(viewer.id, "create", "report", report.id, {
      mediaId,
      reason,
    });
  },
);
