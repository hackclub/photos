"use server";

import { randomBytes } from "node:crypto";
import { and, eq, like, or } from "drizzle-orm";
import { z } from "zod";
import { bannerFileProblem, isHeicData } from "@/lib/media-files";
import { parseSlackIds } from "@/lib/slack-id";
import { adminAction, id, userAction } from "@/server/action";
import { auditLog } from "@/server/audit";
import { canCreateEvents, canManageEvent } from "@/server/auth/permissions";
import { forgetViewer, type Viewer } from "@/server/auth/viewer";
import { inBackground } from "@/server/background";
import { db } from "@/server/db";
import {
  eventAdmins,
  eventFaceIndexes,
  eventParticipants,
  events,
  media,
  pendingEventAdmins,
  series,
  seriesAdmins,
} from "@/server/db/schema";
import { AppError, ensure, isDuplicate } from "@/server/errors";
import { matchJoinedAlbum } from "@/server/faces/enroll";
import { vision } from "@/server/faces/vision-client";
import { logger } from "@/server/logger";
import { renderBanner } from "@/server/media/images";
import { removeMedia, storedFiles } from "@/server/media/remove";
import { deleteObject, putObject } from "@/server/media/storage";
import { refreshPages } from "@/server/revalidate";
import { managedEvent, managedSeries } from "./access";
import {
  type AlbumKind,
  albumInput,
  albumKind,
  bulkAlbumInput,
  folderInput,
} from "./input";

const newInviteCode = () => randomBytes(16).toString("hex");

/** Slugs are unique, so the database has the last word on them. */
async function withFreeSlug<T>(kind: AlbumKind, save: () => Promise<T>) {
  try {
    return await save();
  } catch (error) {
    if (!isDuplicate(error)) throw error;
    throw new AppError(
      kind === "event"
        ? "An album with this slug already exists."
        : "A folder with this slug already exists.",
    );
  }
}

const managed = (viewer: Viewer, kind: AlbumKind, entityId: string) =>
  kind === "event"
    ? managedEvent(viewer, entityId)
    : managedSeries(viewer, entityId);

export const isSlugTaken = userAction(
  "Failed to check the link",
  [albumKind, z.string().max(200)],
  async (viewer, kind, slug) => {
    ensure(canCreateEvents(viewer), "Forbidden");
    const row =
      kind === "event"
        ? await db.query.events.findFirst({
            where: eq(events.slug, slug),
            columns: { id: true },
          })
        : await db.query.series.findFirst({
            where: eq(series.slug, slug),
            columns: { id: true },
          });
    return { taken: Boolean(row) };
  },
);

// ------------------------------------------------------------- joining ----

export const joinEvent = userAction(
  "Failed to join the album",
  [id, z.string().trim().optional()],
  async (viewer, eventId, inviteCode) => {
    const event = await db.query.events.findFirst({
      where: eq(events.id, eventId),
    });
    ensure(event, "Album not found");
    const joined = await db.query.eventParticipants.findFirst({
      where: and(
        eq(eventParticipants.eventId, eventId),
        eq(eventParticipants.userId, viewer.id),
      ),
      columns: { id: true },
    });
    if (!joined) {
      if (event.requiresInvite && !canManageEvent(viewer, event)) {
        ensure(inviteCode, "Invite code required");
        ensure(inviteCode === event.inviteCode, "Invalid invite code");
      }
      await db
        .insert(eventParticipants)
        .values({ eventId, userId: viewer.id })
        .onConflictDoNothing();
      await auditLog(viewer.id, "join", "event", eventId);
      refreshPages();
    }
    inBackground("Matching faces after joining", () =>
      matchJoinedAlbum(eventId, viewer.id),
    );
  },
);

/** Takes their photos along, except the ones only admins may delete. */
export const leaveEvent = userAction(
  "Failed to leave the album",
  [id],
  async (viewer, eventId) => {
    const mine = await db.query.media.findMany({
      where: and(
        eq(media.eventId, eventId),
        eq(media.uploadedById, viewer.id),
        viewer.isGlobalAdmin
          ? undefined
          : eq(media.globalAdminOnlyDelete, false),
      ),
      columns: storedFiles,
    });
    ensure(
      await removeMedia(mine),
      "Your photos couldn't be deleted. Try again.",
    );
    await db
      .delete(eventParticipants)
      .where(
        and(
          eq(eventParticipants.eventId, eventId),
          eq(eventParticipants.userId, viewer.id),
        ),
      );
    await auditLog(viewer.id, "leave", "event", eventId);
    refreshPages();
  },
);

// -------------------------------------------------------------- albums ----

export const createEvent = userAction(
  "Failed to create album",
  [albumInput],
  async (viewer, input) => {
    ensure(canCreateEvents(viewer), "Forbidden");
    if (!viewer.isGlobalAdmin) {
      ensure(input.seriesId, "Folder is required");
      ensure(viewer.adminSeriesIds.has(input.seriesId), "Forbidden");
    }
    const event = await withFreeSlug("event", () =>
      db.transaction(async (tx) => {
        const [created] = await tx
          .insert(events)
          .values({
            ...input,
            inviteCode: input.requiresInvite ? newInviteCode() : null,
            createdById: viewer.id,
          })
          .returning({ id: events.id, slug: events.slug });
        await tx
          .insert(eventAdmins)
          .values({ eventId: created.id, userId: viewer.id });
        return created;
      }),
    );
    forgetViewer(viewer.id);
    await auditLog(viewer.id, "create", "event", event.id, {
      name: input.name,
      slug: input.slug,
    });
    refreshPages();
    return event;
  },
);

export const updateEvent = userAction(
  "Failed to update album",
  [id, albumInput],
  async (viewer, eventId, input) => {
    const event = await managedEvent(viewer, eventId);
    const seriesId = input.seriesId ?? null;
    ensure(
      seriesId === event.seriesId || viewer.isGlobalAdmin,
      "Only global admins can move albums",
    );
    const inviteCode = input.requiresInvite
      ? (event.inviteCode ?? newInviteCode())
      : null;
    await withFreeSlug("event", () =>
      db
        .update(events)
        .set({ ...input, seriesId, inviteCode, updatedAt: new Date() })
        .where(eq(events.id, eventId)),
    );
    await auditLog(viewer.id, "update", "event", eventId, {
      changes: Object.keys(input),
    });
    refreshPages();
    return { slug: input.slug, inviteCode };
  },
);

export const regenerateInviteCode = userAction(
  "Failed to regenerate invite code",
  [id],
  async (viewer, eventId) => {
    await managedEvent(viewer, eventId);
    const inviteCode = newInviteCode();
    await db
      .update(events)
      .set({ inviteCode, updatedAt: new Date() })
      .where(eq(events.id, eventId));
    await auditLog(viewer.id, "update", "event", eventId, {
      action: "regenerate_invite_code",
    });
    refreshPages();
    return { inviteCode };
  },
);

export const deleteEvent = userAction(
  "Failed to delete the album",
  [id],
  async (viewer, eventId) => {
    const event = await managedEvent(viewer, eventId);
    const photos = await db.query.media.findMany({
      where: eq(media.eventId, eventId),
      columns: storedFiles,
    });
    ensure(
      await removeMedia(photos, { rebuildFaces: false }),
      "Storage didn't delete the photos, so the album is still there. Try again.",
    );
    const index = await db.query.eventFaceIndexes.findFirst({
      where: eq(eventFaceIndexes.eventId, eventId),
      columns: { galleryId: true },
    });
    if (index?.galleryId) await vision.deleteGallery(index.galleryId);
    if (event.bannerS3Key) await deleteObject(event.bannerS3Key);
    await db.delete(events).where(eq(events.id, eventId));
    await auditLog(viewer.id, "delete", "event", eventId, { name: event.name });
    refreshPages();
  },
);

/** From a spreadsheet. A bad row doesn't stop the others. */
export const bulkCreateEvents = userAction(
  "Failed to create albums",
  [id, z.array(bulkAlbumInput).max(500)],
  async (viewer, seriesId, rows) => {
    await managedSeries(viewer, seriesId);
    const errors: string[] = [];
    for (const row of rows) {
      const { adminUserIds, pendingAdminSlackIds, ...album } = row;
      try {
        const slug = await nextFreeSlug(album.slug);
        const adminIds = [...new Set([viewer.id, ...adminUserIds])];
        const slackIds = viewer.isGlobalAdmin
          ? parseSlackIds(pendingAdminSlackIds)
          : [];
        const eventId = await db.transaction(async (tx) => {
          const [created] = await tx
            .insert(events)
            .values({
              ...album,
              slug,
              seriesId,
              inviteCode: album.requiresInvite ? newInviteCode() : null,
              createdById: viewer.id,
            })
            .returning({ id: events.id });
          await tx
            .insert(eventAdmins)
            .values(
              adminIds.map((userId) => ({ eventId: created.id, userId })),
            );
          if (slackIds.length) {
            await tx.insert(pendingEventAdmins).values(
              slackIds.map((slackId) => ({
                eventId: created.id,
                slackId,
                grantedById: viewer.id,
              })),
            );
          }
          return created.id;
        });
        adminIds.forEach(forgetViewer);
        await auditLog(viewer.id, "create", "event", eventId, {
          name: album.name,
          seriesId,
        });
      } catch (error) {
        logger.error(`Creating the album ${row.name} failed`, error);
        errors.push(`${row.name} couldn't be created`);
      }
    }
    refreshPages();
    return { created: rows.length - errors.length, errors };
  },
);

/** "berlin", or "berlin-2" when that's taken. */
async function nextFreeSlug(slug: string) {
  const rows = await db
    .select({ slug: events.slug })
    .from(events)
    .where(or(eq(events.slug, slug), like(events.slug, `${slug}-%`)));
  const taken = new Set(rows.map((row) => row.slug));
  let free = slug;
  for (let n = 1; taken.has(free); n++) free = `${slug}-${n}`;
  return free;
}

// ------------------------------------------------------------- folders ----

export const createSeries = adminAction(
  "Failed to create folder",
  [folderInput],
  async (viewer, input) => {
    const folder = await withFreeSlug("series", () =>
      db.transaction(async (tx) => {
        const [created] = await tx
          .insert(series)
          .values({ ...input, createdById: viewer.id })
          .returning({ id: series.id, slug: series.slug });
        await tx
          .insert(seriesAdmins)
          .values({ seriesId: created.id, userId: viewer.id });
        return created;
      }),
    );
    forgetViewer(viewer.id);
    await auditLog(viewer.id, "create", "series", folder.id, {
      name: input.name,
      slug: input.slug,
    });
    refreshPages();
    return folder;
  },
);

export const updateSeries = userAction(
  "Failed to update folder",
  [id, folderInput],
  async (viewer, seriesId, input) => {
    await managedSeries(viewer, seriesId);
    await withFreeSlug("series", () =>
      db
        .update(series)
        .set({ ...input, updatedAt: new Date() })
        .where(eq(series.id, seriesId)),
    );
    await auditLog(viewer.id, "update", "series", seriesId, {
      changes: Object.keys(input),
    });
    refreshPages();
    return { slug: input.slug };
  },
);

/** The albums in it stay. They're just not in a folder anymore. */
export const deleteSeries = userAction(
  "Failed to delete the folder",
  [id],
  async (viewer, seriesId) => {
    const folder = await managedSeries(viewer, seriesId);
    if (folder.bannerS3Key) await deleteObject(folder.bannerS3Key);
    await db.delete(series).where(eq(series.id, seriesId));
    await auditLog(viewer.id, "delete", "series", seriesId, {
      name: folder.name,
    });
    refreshPages();
  },
);

// ------------------------------------------------------------- banners ----

async function saveBanner(
  viewer: Viewer,
  kind: AlbumKind,
  entityId: string,
  bannerS3Key: string | null,
) {
  const table = kind === "event" ? events : series;
  await db
    .update(table)
    .set({ bannerS3Key, updatedAt: new Date() })
    .where(eq(table.id, entityId));
  await auditLog(viewer.id, "update", kind, entityId, {
    action: bannerS3Key ? "upload_banner" : "delete_banner",
  });
  refreshPages();
}

export const uploadBanner = userAction(
  "Failed to upload banner",
  [albumKind, id, z.instanceof(FormData)],
  async (viewer, kind, entityId, form) => {
    await managed(viewer, kind, entityId);
    const file = form.get("banner");
    ensure(file instanceof File, "No file provided");
    const problem = bannerFileProblem(file);
    ensure(!problem, problem ?? "");
    const source = Buffer.from(await file.arrayBuffer());
    ensure(!isHeicData(source), "Unsupported image format");
    const key = `${kind === "event" ? "events" : "series"}/${entityId}/banner.jpg`;
    await putObject(key, await renderBanner(source), "image/jpeg");
    await saveBanner(viewer, kind, entityId, key);
  },
);

export const removeBanner = userAction(
  "Failed to delete banner",
  [albumKind, id],
  async (viewer, kind, entityId) => {
    const { bannerS3Key } = await managed(viewer, kind, entityId);
    if (bannerS3Key) await deleteObject(bannerS3Key);
    await saveBanner(viewer, kind, entityId, null);
  },
);
