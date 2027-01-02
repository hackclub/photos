import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { APP_URL } from "@/lib/constants";
import { createOgMetadata, createPageOgMetadata } from "@/lib/page-metadata";
import { getUserDisplayName } from "@/lib/user-display";
import { db } from "@/server/db";
import { facePrivacyPreferences, media, users } from "@/server/db/schema";

/**
 * Link previews are for crawlers and other people's chat apps, not for the
 * signed-in viewer, so none of this depends on a session and only public albums
 * are described.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const abs = (path: string) => new URL(path, APP_URL).toString();

/** Preview metadata for a link to one photo, or null if there is no such photo. */
export async function photoOgMetadata(options: {
  photoId: string | undefined;
  path: string;
  context: string;
  description: string;
  accept?: (item: { eventId: string; uploadedById: string }) => boolean;
}): Promise<Metadata | null> {
  const { photoId, path, context, description, accept } = options;
  if (!photoId || !UUID.test(photoId)) return null;
  const item = await db.query.media.findFirst({
    where: eq(media.id, photoId),
    columns: {
      id: true,
      caption: true,
      filename: true,
      blurStatus: true,
      eventId: true,
      uploadedById: true,
    },
    with: { event: { columns: { name: true, visibility: true } } },
  });
  if (!item || item.blurStatus === "pending") return null;
  if (item.event.visibility !== "public") return null;
  if (accept && !accept(item)) return null;
  const name = item.caption || item.filename;
  return createOgMetadata({
    title: `${name} | ${context}`,
    description,
    path,
    imagePath: abs(`/api/og/photo/${item.id}.png`),
    imageAlt: name,
  });
}

export async function userOgMetadata(
  username: string,
  photo?: string,
): Promise<Metadata> {
  const isUuid = UUID.test(username);
  let user = await db.query.users.findFirst({
    where: isUuid ? eq(users.id, username) : eq(users.handle, username),
  });
  if (user?.migrationMode && user.migratedToUserId) {
    const target = await db.query.users.findFirst({
      where: eq(users.id, user.migratedToUserId),
    });
    if (target) user = target;
  }
  if (!user || user.isBanned || user.deletedAt) {
    return { title: "User Not Found" };
  }
  // A hidden profile is the person's own choice; keep it generic.
  const privacy = await db.query.facePrivacyPreferences.findFirst({
    where: eq(facePrivacyPreferences.userId, user.id),
    columns: { hideProfile: true },
  });
  if (privacy?.hideProfile) return createPageOgMetadata("private");
  const displayName = getUserDisplayName(user);
  const description = user.bio || `@${user.handle} on Hack Club Photos`;
  const owner = user;
  const photoMetadata = await photoOgMetadata({
    photoId: photo,
    path: `/users/${username}?photo=${photo}`,
    context: displayName,
    description,
    accept: (item) => item.uploadedById === owner.id,
  });
  if (photoMetadata) return photoMetadata;
  return createOgMetadata({
    title: `${displayName}${user.handle ? ` (@${user.handle})` : ""} | Hack Club Photos`,
    description,
    path: `/users/${username}`,
    imagePath: abs(`/api/og/user/${encodeURIComponent(username)}.png`),
    imageAlt: displayName,
    type: "profile",
  });
}
