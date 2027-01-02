"use server";
import { and, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { auditLog } from "@/server/audit";
import { getSession } from "@/server/auth/session";
import { db } from "@/server/db";
import { media, shareLinks } from "@/server/db/schema";
import { logger } from "@/server/logger";
import { withoutLocation } from "@/lib/without-location";
import { can, getUserContext } from "@/server/auth/policy";
import { toPublicUser } from "@/lib/user-display";
export async function createShareLink(
  mediaId: string,
  type: "view" | "raw" = "view",
) {
  const session = await getSession();
  const user = await getUserContext(session?.id);
  if (!user) {
    return { success: false, error: "Unauthorized" };
  }
  try {
    const mediaItem = await db.query.media.findFirst({
      where: eq(media.id, mediaId),
      with: {
        event: true,
      },
    });
    if (!mediaItem) {
      return { success: false, error: "Media not found" };
    }
    if (!(await can(user, "create", "share_link", mediaItem))) {
      return { success: false, error: "Unauthorized" };
    }
    if (mediaItem.blurStatus === "pending") {
      return { success: false, error: "Media is under review" };
    }
    const existingLink = await db.query.shareLinks.findFirst({
      where: and(
        eq(shareLinks.mediaId, mediaId),
        eq(shareLinks.createdById, user.id),
        eq(shareLinks.type, type),
        eq(shareLinks.isRevoked, false),
      ),
    });
    if (existingLink) {
      return { success: true, token: existingLink.token };
    }
    const token = nanoid(12);
    await db.insert(shareLinks).values({
      token,
      mediaId,
      createdById: user.id,
      type,
    });
    await auditLog(user.id, "create", "share_link", token, {
      mediaId,
      type,
    });
    return { success: true, token };
  } catch (error) {
    logger.error("Failed to create share link:", error);
    return { success: false, error: "Failed to create share link" };
  }
}
export async function revokeShareLink(token: string) {
  const session = await getSession();
  const user = await getUserContext(session?.id);
  if (!user) {
    return { success: false, error: "Unauthorized" };
  }
  try {
    const link = await db.query.shareLinks.findFirst({
      where: eq(shareLinks.token, token),
    });
    if (!link) {
      return { success: false, error: "Link not found" };
    }
    if (!(await can(user, "delete", "share_link", link))) {
      return { success: false, error: "Unauthorized" };
    }
    await db
      .update(shareLinks)
      .set({ isRevoked: true })
      .where(eq(shareLinks.token, token));
    await auditLog(user.id, "delete", "share_link", token, {
      mediaId: link.mediaId,
    });
    return { success: true };
  } catch (error) {
    logger.error("Failed to revoke share link:", error);
    return { success: false, error: "Failed to revoke share link" };
  }
}
export async function getSharedMedia(
  token: string,
  options: { countView?: boolean } = {},
) {
  try {
    const link = await db.query.shareLinks.findFirst({
      where: and(eq(shareLinks.token, token), eq(shareLinks.isRevoked, false)),
      with: {
        media: {
          columns: {
            id: true,
            filename: true,
            mimeType: true,
            caption: true,
            width: true,
            height: true,
            blurStatus: true,
            uploadedAt: true,
            s3Key: true,
            exifData: true,
          },
          with: {
            uploadedBy: {
              columns: {
                id: true,
                preferredName: true,
                handle: true,
                slackId: true,
              },
            },
            event: {
              columns: {
                id: true,
                name: true,
                slug: true,
                visibility: true,
                allowPublicSharing: true,
              },
            },
          },
        },
        createdBy: {
          columns: {
            id: true,
            preferredName: true,
            handle: true,
            slackId: true,
            isBanned: true,
          },
        },
      },
    });
    if (!link?.media || link.createdBy.isBanned) {
      return { success: false, error: "Link not found or expired" };
    }
    if (link.media.event && link.media.event.allowPublicSharing === false) {
      return {
        success: false,
        error: "Public sharing is disabled for this event",
      };
    }
    if (link.media.blurStatus === "pending") {
      return { success: false, error: "Media is under review" };
    }
    if (options.countView !== false) {
      db.update(shareLinks)
        .set({ views: link.views + 1 })
        .where(eq(shareLinks.token, token))
        .catch((error) => {
          logger.error("Failed to update share link view count:", error);
        });
    }
    return {
      success: true,
      link: {
        ...link,
        media: {
          ...link.media,
          exifData: withoutLocation(link.media.exifData),
          uploadedBy: toPublicUser(link.media.uploadedBy),
        },
        createdBy: toPublicUser(link.createdBy),
      },
    };
  } catch (error) {
    logger.error("Failed to get shared media:", error);
    return { success: false, error: "Failed to retrieve media" };
  }
}
