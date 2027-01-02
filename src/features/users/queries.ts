import "server-only";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getAlbumsAndFolders } from "@/features/albums/queries";
import { toPublicUser } from "@/lib/user-display";
import { isUuid } from "@/lib/uuid";
import type { Viewer } from "@/server/auth/viewer";
import { db } from "@/server/db";
import {
  blurRequests,
  facePrivacyPreferences,
  reports,
  users,
} from "@/server/db/schema";
import { defineQuery, defineUserQuery, nothing } from "@/server/query";

/** People can hide their profile from everyone but admins. */
async function mayOpenProfile(viewer: Viewer | null, userId: string) {
  if (viewer?.isGlobalAdmin || viewer?.id === userId) return true;
  const privacy = await db.query.facePrivacyPreferences.findFirst({
    where: eq(facePrivacyPreferences.userId, userId),
    columns: { hideProfile: true },
  });
  return !privacy?.hideProfile;
}

/** Someone by handle or id. `movedTo` when they merged into another account. */
export async function findProfile(viewer: Viewer | null, username: string) {
  const user = await db.query.users.findFirst({
    where: isUuid(username)
      ? eq(users.id, username)
      : eq(users.handle, username),
  });
  if (user?.migrationMode && user.migratedToUserId) {
    const target = await db.query.users.findFirst({
      where: eq(users.id, user.migratedToUserId),
      columns: { id: true, handle: true, deletedAt: true },
    });
    if (target && !target.deletedAt) return { movedTo: target };
  }
  if (!user || user.deletedAt) return null;
  if (!(await mayOpenProfile(viewer, user.id))) return null;
  return {
    profile: {
      ...toPublicUser(user),
      preferredName: user.preferredName,
      bio: user.bio,
      socialLinks: user.socialLinks as Record<string, string> | null,
      isBanned: user.isBanned,
      banReason: viewer?.isGlobalAdmin ? user.banReason : null,
    },
  };
}
export type Profile = NonNullable<
  NonNullable<Awaited<ReturnType<typeof findProfile>>>["profile"]
>;

const photo = { columns: { id: true, filename: true } } as const;

export const userQueries = {
  profileAlbums: defineQuery(z.guid(), async (viewer, memberId) => {
    if (viewer?.isBanned || !(await mayOpenProfile(viewer, memberId))) {
      return [];
    }
    return (await getAlbumsAndFolders(viewer, { memberId })).albums;
  }),

  myReports: defineUserQuery(nothing, async (viewer) =>
    db.query.reports.findMany({
      where: eq(reports.reporterId, viewer.id),
      orderBy: [desc(reports.createdAt)],
      limit: 200,
      columns: {
        id: true,
        reason: true,
        status: true,
        resolutionNotes: true,
        createdAt: true,
      },
      with: { media: photo },
    }),
  ),
  myBlurRequests: defineUserQuery(nothing, async (viewer) =>
    db.query.blurRequests.findMany({
      where: eq(blurRequests.requesterId, viewer.id),
      orderBy: [desc(blurRequests.createdAt)],
      limit: 200,
      columns: { id: true, status: true, source: true, createdAt: true },
      with: { media: photo },
    }),
  ),
};
