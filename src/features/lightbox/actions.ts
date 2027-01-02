"use server";

import { randomBytes } from "node:crypto";
import { and, count, eq } from "drizzle-orm";
import { z } from "zod";
import { publicUserColumns, toPublicUser } from "@/lib/user-display";
import { id, userAction } from "@/server/action";
import { auditLog } from "@/server/audit";
import {
  canManageEvent,
  canViewEvent,
  eventAccess,
} from "@/server/auth/permissions";
import type { Viewer } from "@/server/auth/viewer";
import { db } from "@/server/db";
import {
  commentLikes,
  faceMatchSuggestions,
  mediaComments,
  mediaLikes,
  mediaMentions,
  shareLinks,
  users,
} from "@/server/db/schema";
import { ensure } from "@/server/errors";
import { visibleMedia } from "@/server/media/access";
import { notify } from "@/server/slack/notify";

// --------------------------------------------------------------- likes ----

export const setMediaLike = userAction(
  "Failed to toggle like",
  [id, z.boolean()],
  async (viewer, mediaId, liked) => {
    await visibleMedia(viewer, mediaId);
    const mine = and(
      eq(mediaLikes.mediaId, mediaId),
      eq(mediaLikes.userId, viewer.id),
    );
    if (liked) {
      const added = await db
        .insert(mediaLikes)
        .values({ mediaId, userId: viewer.id })
        .onConflictDoNothing()
        .returning({ id: mediaLikes.id });
      if (added.length) notify.mediaLike(mediaId, viewer.id);
    } else await db.delete(mediaLikes).where(mine);
    const likeCount = await db.$count(
      mediaLikes,
      eq(mediaLikes.mediaId, mediaId),
    );
    return { likeCount };
  },
);

export const setCommentLike = userAction(
  "Failed to toggle comment like",
  [id, z.boolean()],
  async (viewer, commentId, liked) => {
    await findComment(viewer, commentId);
    if (liked) {
      const added = await db
        .insert(commentLikes)
        .values({ commentId, userId: viewer.id })
        .onConflictDoNothing()
        .returning({ id: commentLikes.id });
      if (added.length) notify.commentLike(commentId, viewer.id);
    } else {
      await db
        .delete(commentLikes)
        .where(
          and(
            eq(commentLikes.commentId, commentId),
            eq(commentLikes.userId, viewer.id),
          ),
        );
    }
    const [row] = await db
      .select({ likeCount: count() })
      .from(commentLikes)
      .where(eq(commentLikes.commentId, commentId));
    return row;
  },
);

// ------------------------------------------------------------ comments ----

/** A comment on a photo this person may see. */
async function findComment(viewer: Viewer, commentId: string) {
  const comment = await db.query.mediaComments.findFirst({
    where: eq(mediaComments.id, commentId),
  });
  ensure(comment, "Comment not found");
  const item = await visibleMedia(viewer, comment.mediaId);
  return { ...comment, event: item.event };
}

export const createComment = userAction(
  "Failed to create comment",
  [
    id,
    z
      .string()
      .trim()
      .min(1, "Comment content is required")
      .max(1000, "Comment is too long (max 1000 characters)"),
    id.optional(),
  ],
  async (viewer, mediaId, content, parentCommentId) => {
    await visibleMedia(viewer, mediaId);
    if (parentCommentId) {
      const parent = await findComment(viewer, parentCommentId);
      ensure(
        parent.mediaId === mediaId,
        "Parent comment does not belong to this media",
      );
    }
    const [comment] = await db
      .insert(mediaComments)
      .values({ mediaId, userId: viewer.id, content, parentCommentId })
      .returning({
        id: mediaComments.id,
        content: mediaComments.content,
        createdAt: mediaComments.createdAt,
      });
    await auditLog(viewer.id, "create", "comment", comment.id, {
      mediaId,
      parentCommentId,
    });
    notify.comment(comment.id);
    return {
      comment: { ...comment, createdAt: comment.createdAt.toISOString() },
    };
  },
);

export const deleteComment = userAction(
  "Failed to delete comment",
  [id],
  async (viewer, commentId) => {
    const comment = await findComment(viewer, commentId);
    ensure(
      comment.userId === viewer.id || canManageEvent(viewer, comment.event),
      "Forbidden",
    );
    await db.delete(mediaComments).where(eq(mediaComments.id, commentId));
    await auditLog(viewer.id, "delete", "comment", commentId, {
      mediaId: comment.mediaId,
    });
  },
);

// ------------------------------------------------------- who's in there ----

/** Merged accounts stand for the account they went into. */
async function findPerson(userId: string) {
  const columns = {
    ...publicUserColumns,
    migrationMode: true,
    migratedToUserId: true,
  } as const;
  const find = (wanted: string) =>
    db.query.users.findFirst({ where: eq(users.id, wanted), columns });
  const user = await find(userId);
  return user?.migrationMode && user.migratedToUserId
    ? find(user.migratedToUserId)
    : user;
}

export const addMention = userAction(
  "Failed to add mention",
  [id, id],
  async (viewer, mediaId, userId) => {
    await visibleMedia(viewer, mediaId);
    const person = await findPerson(userId);
    ensure(person, "User not found");
    const added = await db
      .insert(mediaMentions)
      .values({ mediaId, userId: person.id })
      .onConflictDoNothing()
      .returning({ userId: mediaMentions.userId });
    ensure(added.length, "User already mentioned");
    await auditLog(viewer.id, "create", "mention", `${mediaId}:${person.id}`, {
      mediaId,
      mentionedUserId: person.id,
    });
    notify.mention(mediaId, person.id, viewer.id);
    return { user: toPublicUser(person) };
  },
);

export const removeMention = userAction(
  "Failed to remove mention",
  [id, id],
  async (viewer, mediaId, userId) => {
    const item = await visibleMedia(viewer, mediaId);
    const personId = (await findPerson(userId))?.id ?? userId;
    ensure(
      [personId, item.uploadedById].includes(viewer.id) ||
        canManageEvent(viewer, item.event),
      "Forbidden",
    );
    await db
      .delete(mediaMentions)
      .where(
        and(
          eq(mediaMentions.mediaId, mediaId),
          eq(mediaMentions.userId, personId),
        ),
      );
    await auditLog(viewer.id, "delete", "mention", `${mediaId}:${personId}`, {
      mediaId,
      mentionedUserId: personId,
    });
  },
);

/**
 * "That's me" or "that's not me". Only ever about yourself: even admins can't
 * say who someone else is.
 */
export const reviewFaceSuggestion = userAction(
  "Failed to save that",
  [id, z.boolean()],
  async (viewer, suggestionId, isMe) => {
    const suggestion = await db.query.faceMatchSuggestions.findFirst({
      where: eq(faceMatchSuggestions.id, suggestionId),
      columns: { userId: true, mediaId: true },
      with: {
        media: {
          columns: { id: true },
          with: { event: { columns: eventAccess } },
        },
      },
    });
    ensure(suggestion, "Suggestion not found");
    ensure(
      suggestion.userId === viewer.id &&
        (await canViewEvent(viewer, suggestion.media.event)),
      "Forbidden",
    );
    const { mediaId } = suggestion;
    const status = isMe ? "accepted" : "rejected";
    const now = new Date();
    const changed = await db.transaction(async (tx) => {
      const updated = await tx
        .update(faceMatchSuggestions)
        .set({
          status,
          reviewedById: viewer.id,
          reviewedAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(faceMatchSuggestions.id, suggestionId),
            eq(faceMatchSuggestions.status, "pending"),
          ),
        )
        .returning({ id: faceMatchSuggestions.id });
      // On purpose without a Slack message: they just said so themselves.
      if (updated.length && isMe) {
        await tx
          .insert(mediaMentions)
          .values({ mediaId, userId: viewer.id })
          .onConflictDoNothing();
      }
      return updated.length > 0;
    });
    if (!changed) {
      const current = await db.query.faceMatchSuggestions.findFirst({
        where: eq(faceMatchSuggestions.id, suggestionId),
        columns: { status: true },
      });
      // Pressing it twice is fine.
      ensure(current?.status === status, "Suggestion was already reviewed");
      return;
    }
    await auditLog(viewer.id, "update", "face_match_suggestion", suggestionId, {
      status,
      mediaId,
    });
  },
);

// ------------------------------------------------------------- sharing ----

export const createShareLink = userAction(
  "Failed to create share link",
  [id, z.enum(["view", "raw"]).default("view")],
  async (viewer, mediaId, type) => {
    const item = await visibleMedia(viewer, mediaId);
    ensure(
      item.event.allowPublicSharing || viewer.isGlobalAdmin,
      "Public sharing is disabled for this album",
    );
    ensure(item.blurStatus !== "pending", "Media is under review");
    const existing = await db.query.shareLinks.findFirst({
      where: and(
        eq(shareLinks.mediaId, mediaId),
        eq(shareLinks.createdById, viewer.id),
        eq(shareLinks.type, type),
        eq(shareLinks.isRevoked, false),
      ),
      columns: { token: true },
    });
    if (existing) return existing;
    const token = randomBytes(9).toString("base64url");
    await db
      .insert(shareLinks)
      .values({ token, mediaId, createdById: viewer.id, type });
    await auditLog(viewer.id, "create", "share_link", token, { mediaId, type });
    return { token };
  },
);
