"use server";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { toPublicUser } from "@/lib/user-display";
import { auditLog } from "@/server/audit";
import { can, getUserContext } from "@/server/auth/policy";
import { getSession } from "@/server/auth/session";
import { db } from "@/server/db";
import {
  faceMatchSuggestions,
  media,
  mediaMentions,
  users,
} from "@/server/db/schema";
import { logger } from "@/server/logger";
export async function addMention(mediaId: string, userId: string) {
  const session = await getSession();
  const currentUser = await getUserContext(session?.id);
  if (!currentUser) {
    return { success: false, error: "Unauthorized" };
  }
  try {
    const mediaItem = await db.query.media.findFirst({
      where: eq(media.id, mediaId),
      with: { event: true },
    });
    if (!mediaItem) {
      return { success: false, error: "Media not found" };
    }
    if (
      !(await can(currentUser, "create", "mention", {
        media: mediaItem,
        targetUserId: userId,
      }))
    ) {
      return { success: false, error: "Unauthorized" };
    }
    const user = await db.query.users.findFirst({
      where: eq(users.id, userId),
      columns: {
        id: true,
        handle: true,
        preferredName: true,
        slackId: true,
        migrationMode: true,
        migratedToUserId: true,
      },
    });
    if (!user) {
      return { success: false, error: "User not found" };
    }
    const targetUserId =
      user.migrationMode && user.migratedToUserId
        ? user.migratedToUserId
        : userId;
    const targetUser =
      targetUserId === userId
        ? user
        : await db.query.users.findFirst({
            where: eq(users.id, targetUserId),
            columns: {
              id: true,
              handle: true,
              preferredName: true,
              slackId: true,
            },
          });
    if (!targetUser) {
      return { success: false, error: "Migration target not found" };
    }
    const existingMention = await db.query.mediaMentions.findFirst({
      where: and(
        eq(mediaMentions.mediaId, mediaId),
        eq(mediaMentions.userId, targetUserId),
      ),
    });
    if (existingMention) {
      return { success: false, error: "User already mentioned" };
    }
    await db.insert(mediaMentions).values({
      mediaId,
      userId: targetUserId,
    });
    await auditLog(
      currentUser.id,
      "create",
      "mention",
      `${mediaId}:${userId}`,
      {
        mediaId,
        mentionedUserId: targetUserId,
      },
    );
    try {
      const { notifyMention } = await import("@/server/slack/notifications");
      notifyMention(mediaId, targetUserId, currentUser.id).catch((error) => {
        logger.error("Failed to enqueue Slack mention notification:", error);
      });
    } catch (error) {
      logger.error("Failed to load Slack mention notification:", error);
    }
    return { success: true, user: toPublicUser(targetUser) };
  } catch (error) {
    logger.error("Failed to add mention:", error);
    return { success: false, error: "Failed to add mention" };
  }
}
export async function removeMention(mediaId: string, userId: string) {
  const session = await getSession();
  const currentUser = await getUserContext(session?.id);
  if (!currentUser) {
    return { success: false, error: "Unauthorized" };
  }
  try {
    const mediaItem = await db.query.media.findFirst({
      where: eq(media.id, mediaId),
      with: { event: true },
    });
    if (!mediaItem) {
      return { success: false, error: "Media not found" };
    }
    const user = await db.query.users.findFirst({
      where: eq(users.id, userId),
      columns: {
        id: true,
        migrationMode: true,
        migratedToUserId: true,
      },
    });
    const resolvedUserId =
      user?.migrationMode && user?.migratedToUserId
        ? user.migratedToUserId
        : userId;
    if (
      !(await can(currentUser, "delete", "mention", {
        media: mediaItem,
        targetUserId: resolvedUserId,
      }))
    ) {
      return { success: false, error: "Unauthorized" };
    }
    await db
      .delete(mediaMentions)
      .where(
        and(
          eq(mediaMentions.mediaId, mediaId),
          eq(mediaMentions.userId, resolvedUserId),
        ),
      );
    await auditLog(
      currentUser.id,
      "delete",
      "mention",
      `${mediaId}:${userId}`,
      {
        mediaId,
        mentionedUserId: userId,
      },
    );
    return { success: true };
  } catch (error) {
    logger.error("Failed to remove mention:", error);
    return { success: false, error: "Failed to remove mention" };
  }
}
export async function getMediaMentions(mediaId: string) {
  const session = await getSession();
  const currentUser = await getUserContext(session?.id);
  try {
    const mediaItem = await db.query.media.findFirst({
      where: eq(media.id, mediaId),
      with: { event: true },
    });
    if (!mediaItem) {
      return { success: false, error: "Media not found" };
    }
    if (!(await can(currentUser, "view", "mention", mediaItem))) {
      if (!currentUser) return { success: false, error: "Unauthorized" };
      return { success: false, error: "Forbidden" };
    }
    const results = await db.query.mediaMentions.findMany({
      where: eq(mediaMentions.mediaId, mediaId),
      with: {
        user: {
          columns: {
            id: true,
            handle: true,
            preferredName: true,
            slackId: true,
          },
        },
      },
    });
    // Pending suggestions are shown like any other tag. Only the person
    // themself can make them permanent.
    const pending = await db.query.faceMatchSuggestions.findMany({
      where: and(
        eq(faceMatchSuggestions.mediaId, mediaId),
        eq(faceMatchSuggestions.status, "pending"),
      ),
      columns: { id: true, userId: true },
      with: {
        user: {
          columns: {
            id: true,
            handle: true,
            preferredName: true,
            slackId: true,
          },
          with: {
            facePrivacyPreference: {
              columns: { hideAiSuggestions: true, hideMentions: true },
            },
          },
        },
      },
    });
    const confirmedIds = new Set(results.map((r) => r.user.id));
    const suggested = pending.filter(
      (item) =>
        !confirmedIds.has(item.userId) &&
        (item.userId === currentUser?.id ||
          !(
            item.user.facePrivacyPreference?.hideAiSuggestions ||
            item.user.facePrivacyPreference?.hideMentions
          )),
    );
    return {
      success: true,
      mentions: results.map((r) => toPublicUser(r.user)),
      suggestions: suggested.map((item) => ({
        id: item.id,
        user: toPublicUser(item.user),
        canConfirm: item.userId === currentUser?.id,
      })),
    };
  } catch (error) {
    logger.error("Failed to get media mentions:", error);
    return { success: false, error: "Failed to get media mentions" };
  }
}

export async function confirmFaceSuggestion(suggestionId: string) {
  const session = await getSession();
  const currentUser = await getUserContext(session?.id);
  if (!currentUser) return { success: false, error: "Unauthorized" };
  const suggestion = await db.query.faceMatchSuggestions.findFirst({
    where: eq(faceMatchSuggestions.id, suggestionId),
    with: { media: { with: { event: true } } },
  });
  if (!suggestion) {
    return { success: false, error: "Suggestion not found" };
  }
  const allowed =
    suggestion.userId === currentUser.id &&
    (await can(currentUser, "view", "event", suggestion.media.eventId));
  if (!allowed) return { success: false, error: "Forbidden" };
  if (suggestion.status === "accepted") return { success: true };
  if (suggestion.status !== "pending")
    return { success: false, error: "Suggestion was already reviewed" };
  const confirmed = await db.transaction(async (tx) => {
    const [claimed] = await tx
      .update(faceMatchSuggestions)
      .set({
        status: "accepted",
        reviewedById: currentUser.id,
        reviewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(faceMatchSuggestions.id, suggestion.id),
          eq(faceMatchSuggestions.userId, currentUser.id),
          eq(faceMatchSuggestions.status, "pending"),
        ),
      )
      .returning({ id: faceMatchSuggestions.id });
    if (!claimed) return false;
    await tx
      .insert(mediaMentions)
      .values({ mediaId: suggestion.mediaId, userId: suggestion.userId })
      .onConflictDoNothing();
    return true;
  });
  if (!confirmed) {
    const reviewed = await db.query.faceMatchSuggestions.findFirst({
      where: and(
        eq(faceMatchSuggestions.id, suggestion.id),
        eq(faceMatchSuggestions.userId, currentUser.id),
      ),
      columns: { status: true },
    });
    return reviewed?.status === "accepted"
      ? { success: true }
      : { success: false, error: "Suggestion was already reviewed" };
  }
  await auditLog(
    currentUser.id,
    "update",
    "face_match_suggestion",
    suggestion.id,
    {
      status: "accepted",
      mediaId: suggestion.mediaId,
      mentionedUserId: suggestion.userId,
    },
  );
  // Deliberately no Slack notification for suggestions promoted to mentions.
  revalidatePath("/users/[username]", "page");
  return { success: true };
}

export async function rejectFaceSuggestion(suggestionId: string) {
  const session = await getSession();
  const currentUser = await getUserContext(session?.id);
  if (!currentUser) return { success: false, error: "Unauthorized" };
  const suggestion = await db.query.faceMatchSuggestions.findFirst({
    where: eq(faceMatchSuggestions.id, suggestionId),
    with: { media: true },
  });
  if (suggestion?.status !== "pending") {
    return { success: false, error: "Suggestion not found" };
  }
  const allowed =
    suggestion.userId === currentUser.id &&
    (await can(currentUser, "view", "event", suggestion.media.eventId));
  if (!allowed) return { success: false, error: "Forbidden" };
  const [rejected] = await db
    .update(faceMatchSuggestions)
    .set({
      status: "rejected",
      reviewedById: currentUser.id,
      reviewedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(faceMatchSuggestions.id, suggestion.id),
        eq(faceMatchSuggestions.userId, currentUser.id),
        eq(faceMatchSuggestions.status, "pending"),
      ),
    )
    .returning({ id: faceMatchSuggestions.id });
  if (!rejected)
    return { success: false, error: "Suggestion was already reviewed" };
  await auditLog(
    currentUser.id,
    "update",
    "face_match_suggestion",
    suggestion.id,
    {
      status: "rejected",
      mediaId: suggestion.mediaId,
    },
  );
  revalidatePath("/users/[username]", "page");
  return { success: true };
}
