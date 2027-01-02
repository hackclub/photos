"use server";

import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { managedEvent, managedSeries } from "@/features/albums/access";
import { type AlbumKind, albumKind } from "@/features/albums/input";
import {
  deleteExports,
  deleteFaceData,
  deleteUploads,
  deleteUserContent,
} from "@/features/users/deletion";
import { ensureHandleIsFree, handle } from "@/features/users/handle";
import { normalizeSlackId, parseSlackIds } from "@/lib/slack-id";
import { adminAction, id, ids, userAction } from "@/server/action";
import { auditLog } from "@/server/audit";
import { PENDING_OWNER_ID } from "@/server/auth/pending";
import { createSession } from "@/server/auth/session";
import { forgetViewer, type Viewer } from "@/server/auth/viewer";
import { db } from "@/server/db";
import {
  eventAdmins,
  media,
  pendingEventAdmins,
  pendingMediaOwnership,
  pendingSeriesAdmins,
  reports,
  seriesAdmins,
  users,
} from "@/server/db/schema";
import { ensure } from "@/server/errors";
import { refreshPages } from "@/server/revalidate";
import { mergeAccounts, mergeInput } from "./merge";
import { cleanUpFiles, repairMetadata, runExclusively } from "./storage";

// ------------------------------------------------- who runs an album ----

const ensureManages = (viewer: Viewer, kind: AlbumKind, entityId: string) =>
  kind === "event"
    ? managedEvent(viewer, entityId)
    : managedSeries(viewer, entityId);

const findBySlackId = (slackId: string) =>
  db.query.users.findFirst({
    where: eq(users.slackId, slackId),
    columns: { id: true },
  });

async function grant(
  viewer: Viewer,
  kind: AlbumKind,
  entityId: string,
  userId: string,
) {
  const added =
    kind === "event"
      ? await db
          .insert(eventAdmins)
          .values({ eventId: entityId, userId })
          .onConflictDoNothing()
          .returning({ id: eventAdmins.id })
      : await db
          .insert(seriesAdmins)
          .values({ seriesId: entityId, userId })
          .onConflictDoNothing()
          .returning({ id: seriesAdmins.id });
  ensure(added.length, "User is already an admin");
  forgetViewer(userId);
  await auditLog(viewer.id, "update", kind, entityId, {
    action: "add_admin",
    targetUserId: userId,
  });
}

export const addAdmin = userAction(
  "Failed to add admin",
  [albumKind, id, id],
  async (viewer, kind, entityId, userId) => {
    await ensureManages(viewer, kind, entityId);
    await grant(viewer, kind, entityId, userId);
    refreshPages();
  },
);

/** For someone who may not have an account yet. They get it once they do. */
export const addAdminBySlackId = adminAction(
  "Failed to add pending admin",
  [albumKind, id, z.string()],
  async (viewer, kind, entityId, input) => {
    const [slackId] = parseSlackIds(input);
    ensure(slackId, "Enter a valid Slack user ID");
    await ensureManages(viewer, kind, entityId);
    const user = await findBySlackId(slackId);
    if (user) await grant(viewer, kind, entityId, user.id);
    else {
      const values = { slackId, grantedById: viewer.id };
      await revokePending(kind, entityId, slackId);
      if (kind === "event") {
        await db
          .insert(pendingEventAdmins)
          .values({ ...values, eventId: entityId });
      } else {
        await db
          .insert(pendingSeriesAdmins)
          .values({ ...values, seriesId: entityId });
      }
      await auditLog(viewer.id, "update", kind, entityId, {
        action: "add_pending_admin",
        slackId,
      });
    }
    refreshPages();
  },
);

const revokePending = (kind: AlbumKind, entityId: string, slackId: string) =>
  kind === "event"
    ? db
        .delete(pendingEventAdmins)
        .where(
          and(
            eq(pendingEventAdmins.eventId, entityId),
            eq(pendingEventAdmins.slackId, slackId),
            isNull(pendingEventAdmins.claimedAt),
          ),
        )
    : db
        .delete(pendingSeriesAdmins)
        .where(
          and(
            eq(pendingSeriesAdmins.seriesId, entityId),
            eq(pendingSeriesAdmins.slackId, slackId),
            isNull(pendingSeriesAdmins.claimedAt),
          ),
        );

export const removeAdmin = userAction(
  "Failed to remove admin",
  [albumKind, id, id],
  async (viewer, kind, entityId, userId) => {
    await ensureManages(viewer, kind, entityId);
    if (kind === "event") {
      await db
        .delete(eventAdmins)
        .where(
          and(
            eq(eventAdmins.eventId, entityId),
            eq(eventAdmins.userId, userId),
          ),
        );
    } else {
      await db
        .delete(seriesAdmins)
        .where(
          and(
            eq(seriesAdmins.seriesId, entityId),
            eq(seriesAdmins.userId, userId),
          ),
        );
    }
    forgetViewer(userId);
    await auditLog(viewer.id, "update", kind, entityId, {
      action: "remove_admin",
      targetUserId: userId,
    });
    refreshPages();
  },
);

export const removePendingAdmin = adminAction(
  "Failed to remove pending admin",
  [albumKind, id, z.string()],
  async (viewer, kind, entityId, input) => {
    const slackId = normalizeSlackId(input);
    await revokePending(kind, entityId, slackId);
    await auditLog(viewer.id, "update", kind, entityId, {
      action: "remove_pending_admin",
      slackId,
    });
    refreshPages();
  },
);

// ------------------------------------------------------------ accounts ----

const optional = z
  .string()
  .trim()
  .max(1000)
  .transform((text) => text || null);

export const updateUser = adminAction(
  "Failed to update user",
  [
    id,
    z
      .object({
        handle,
        preferredName: optional,
        bio: optional,
        slackId: optional,
        socialLinks: z.record(z.string(), z.string().trim().max(300)),
        /** In bytes. -1 is no limit. */
        storageLimit: z.number().int().min(-1),
      })
      .partial(),
  ],
  async (viewer, userId, input) => {
    if (input.handle) await ensureHandleIsFree(input.handle, userId);
    await db
      .update(users)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(users.id, userId));
    forgetViewer(userId);
    await auditLog(viewer.id, "update", "user", userId, {
      changes: Object.keys(input),
    });
    refreshPages();
  },
);

export const setGlobalAdmin = adminAction(
  "Failed to update admin status",
  [id, z.boolean()],
  async (viewer, userId, isGlobalAdmin) => {
    ensure(userId !== viewer.id, "Cannot change your own admin status");
    await db
      .update(users)
      .set({ isGlobalAdmin, updatedAt: new Date() })
      .where(eq(users.id, userId));
    forgetViewer(userId);
    await auditLog(
      viewer.id,
      isGlobalAdmin ? "promote" : "demote",
      "user",
      userId,
      { role: "global_admin" },
    );
    refreshPages();
  },
);

export const banUser = adminAction(
  "Failed to ban user",
  [
    id,
    z.object({
      reason: optional.optional(),
      deleteContent: z.boolean().default(true),
    }),
  ],
  async (viewer, userId, { reason, deleteContent }) => {
    ensure(userId !== viewer.id, "You can't ban yourself");
    const now = new Date();
    // First of all, so they can't upload more while it's being deleted.
    await db
      .update(users)
      .set({
        isBanned: true,
        bannedAt: now,
        bannedById: viewer.id,
        banReason: reason,
        updatedAt: now,
      })
      .where(eq(users.id, userId));
    forgetViewer(userId);
    await auditLog(viewer.id, "ban", "user", userId, { reason, deleteContent });
    await db
      .update(reports)
      .set({
        status: "ignored",
        resolvedAt: now,
        resolvedById: viewer.id,
        resolutionNotes: "User was banned",
      })
      .where(
        and(eq(reports.reporterId, userId), eq(reports.status, "pending")),
      );
    if (deleteContent) {
      await deleteFaceData(db, userId);
      await deleteExports(userId);
      ensure(
        await deleteUploads(userId),
        "They're banned, but storage didn't delete their photos.",
      );
    }
    refreshPages();
  },
);

export const unbanUser = adminAction(
  "Failed to unban user",
  [id],
  async (viewer, userId) => {
    await db
      .update(users)
      .set({
        isBanned: false,
        bannedAt: null,
        bannedById: null,
        banReason: null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));
    forgetViewer(userId);
    await auditLog(viewer.id, "unban", "user", userId);
    refreshPages();
  },
);

export const deleteUser = adminAction(
  "Failed to delete user",
  [id],
  async (viewer, userId) => {
    ensure(
      userId !== viewer.id,
      "Cannot delete your own account from admin panel",
    );
    ensure(
      await deleteUserContent(userId),
      "Some files could not be removed from storage, so the account was not deleted.",
    );
    await auditLog(viewer.id, "delete", "user", userId);
    refreshPages();
  },
);

export const impersonateUser = adminAction(
  "Failed to impersonate user",
  [id],
  async (viewer, userId) => {
    const user = await db.query.users.findFirst({
      where: and(eq(users.id, userId), isNull(users.deletedAt)),
      columns: { id: true },
    });
    ensure(user, "User not found");
    await auditLog(viewer.id, "impersonate", "user", userId);
    await createSession(userId);
  },
);

export const mergeUsers = adminAction(
  "Failed to merge users",
  [mergeInput],
  async (viewer, input) => {
    await mergeAccounts(input);
    forgetViewer(input.sourceId);
    forgetViewer(input.targetId);
    await auditLog(viewer.id, "merge", "user", input.sourceId, input);
    refreshPages();
  },
);

export const undoMigration = adminAction(
  "Failed to clear migration",
  [id],
  async (viewer, userId) => {
    await db
      .update(users)
      .set({
        migratedToUserId: null,
        migrationMode: null,
        migrationMessage: null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));
    await auditLog(viewer.id, "update", "user", userId, {
      action: "clear_migration",
    });
    refreshPages();
  },
);

// -------------------------------------------------- whose photo it is ----

const noteOwner = (viewer: Viewer, mediaIds: string[], details: object) =>
  auditLog(viewer.id, "update", "media", mediaIds[0], {
    ...details,
    count: mediaIds.length,
    ids: mediaIds,
  });

const clearReservations = (mediaIds: string[]) =>
  db
    .delete(pendingMediaOwnership)
    .where(
      and(
        inArray(pendingMediaOwnership.mediaId, mediaIds),
        isNull(pendingMediaOwnership.resolvedAt),
      ),
    );

async function transfer(viewer: Viewer, mediaIds: string[], ownerId: string) {
  await db
    .update(media)
    .set({ uploadedById: ownerId })
    .where(inArray(media.id, mediaIds));
  await clearReservations(mediaIds);
  await noteOwner(viewer, mediaIds, {
    action: "transfer_ownership",
    newOwnerId: ownerId,
  });
}

export const transferMedia = adminAction(
  "Failed to transfer ownership",
  [ids(500).min(1), id],
  async (viewer, mediaIds, ownerId) => {
    await transfer(viewer, mediaIds, ownerId);
    refreshPages();
  },
);

/** For a Slack user without an account. The photos are theirs once they join. */
export const reserveMedia = adminAction(
  "Failed to reserve ownership",
  [ids(500).min(1), z.string(), z.boolean()],
  async (viewer, mediaIds, input, hideOwner) => {
    const [slackId] = parseSlackIds(input);
    ensure(slackId, "Invalid Slack ID format");
    const owner = await findBySlackId(slackId);
    if (owner) {
      await transfer(viewer, mediaIds, owner.id);
      refreshPages();
      return { pending: false };
    }
    const items = await db.query.media.findMany({
      where: inArray(media.id, mediaIds),
      columns: { id: true, uploadedById: true },
    });
    ensure(items.length, "No media found");
    await clearReservations(mediaIds);
    await db.insert(pendingMediaOwnership).values(
      items.map((item) => ({
        mediaId: item.id,
        slackId,
        showPlaceholder: hideOwner,
        previousOwnerId: item.uploadedById,
        createdById: viewer.id,
      })),
    );
    if (hideOwner) {
      await db
        .update(media)
        .set({ uploadedById: PENDING_OWNER_ID })
        .where(inArray(media.id, mediaIds));
    }
    await noteOwner(viewer, mediaIds, {
      action: "reserve_pending_ownership",
      slackId,
      hideOwner,
    });
    refreshPages();
    return { pending: true };
  },
);

// ------------------------------------------------ reports and storage ----

export const resolveReport = adminAction(
  "Failed to resolve report",
  [id, z.enum(["resolved", "ignored"]), optional.optional()],
  async (viewer, reportId, status, notes) => {
    await db
      .update(reports)
      .set({
        status,
        resolvedAt: new Date(),
        resolvedById: viewer.id,
        resolutionNotes: notes,
      })
      .where(eq(reports.id, reportId));
    await auditLog(viewer.id, "update", "report", reportId, { status, notes });
    refreshPages();
  },
);

/** Also files from just now: someone is looking, and pressed the button. */
export const deleteGhostFiles = adminAction(
  "Cleanup failed",
  [z.string().optional()],
  async (viewer, cursor) => {
    const result = await runExclusively("ghost-file-cleanup", () =>
      cleanUpFiles({ cursor, minAgeMs: 60 * 60_000 }),
    );
    ensure(result, "It's already running");
    await auditLog(viewer.id, "delete", "storage", "ghost_files", result);
    return result;
  },
);

export const repairExif = adminAction(
  "Repairing metadata failed",
  [id.optional()],
  async (viewer, cursor) => {
    const result = await runExclusively("exif-repair", () =>
      repairMetadata(cursor),
    );
    ensure(result, "It's already running");
    await auditLog(viewer.id, "update", "storage", "exif", result);
    return result;
  },
);
