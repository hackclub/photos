import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";

const SECRET_KEYS = new Set([
  "hcaAccessToken",
  "hcaRefreshToken",
  "inviteCode",
]);

/** Everything about you that isn't a file, as JSON. */
export async function exportUserData(userId: string) {
  const userData = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: {
      id: true,
      hackclubId: true,
      email: true,
      name: true,
      preferredName: true,
      handle: true,
      slackId: true,
      verificationStatus: true,
      bio: true,
      socialLinks: true,
      isGlobalAdmin: true,
      storageLimit: true,
      isBanned: true,
      bannedAt: true,
      bannedById: true,
      banReason: true,
      migratedToUserId: true,
      migrationMode: true,
      migrationMessage: true,
      deletedAt: true,
      createdAt: true,
      updatedAt: true,
    },
    with: {
      createdSeries: true,
      createdEvents: true,
      uploadedMedia: true,
      eventParticipations: {
        with: {
          event: true,
        },
      },
      mediaLikes: {
        with: {
          media: {
            columns: {
              id: true,
              eventId: true,
              filename: true,
              mimeType: true,
              uploadedAt: true,
            },
          },
        },
      },
      mediaComments: {
        with: {
          media: {
            columns: {
              id: true,
              eventId: true,
              filename: true,
              mimeType: true,
              uploadedAt: true,
            },
          },
        },
      },
      mentions: {
        with: {
          media: {
            columns: {
              id: true,
              eventId: true,
              filename: true,
              mimeType: true,
              uploadedAt: true,
            },
          },
        },
      },
      apiKeys: true,
    },
  });
  if (!userData) {
    throw new Error("User not found");
  }
  return JSON.stringify(
    {
      ...userData,
      apiKeys: userData.apiKeys.map((key) => ({
        ...key,
        key: `${key.key.substring(0, 8)}...`,
      })),
    },
    (key, value) => (SECRET_KEYS.has(key) ? undefined : value),
    2,
  );
}
