import "server-only";
import { and, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { createOgMetadata, createPageOgMetadata } from "@/lib/page-metadata";
import { getUserDisplayName } from "@/lib/user-display";
import { isUuid } from "@/lib/uuid";
import { db } from "@/server/db";
import {
  events,
  facePrivacyPreferences,
  media,
  series,
  users,
} from "@/server/db/schema";

/*
 * Link previews are for other people's chat apps and search engines. None of
 * this looks at who's signed in, and only public albums are described.
 */

type Page = { path: string; context: string; description: string };
type Photo = { eventId: string; uploadedById: string };

/** For a link to one photo, if that photo is there and public. */
export async function photoMetadata(
  photoId: unknown,
  { path, context, description }: Page,
  belongs: (photo: Photo) => boolean = () => true,
): Promise<Metadata | null> {
  if (typeof photoId !== "string" || !isUuid(photoId)) return null;
  const item = await db.query.media.findFirst({
    where: eq(media.id, photoId),
    columns: {
      caption: true,
      filename: true,
      blurStatus: true,
      eventId: true,
      uploadedById: true,
    },
    with: { event: { columns: { visibility: true } } },
  });
  if (
    !item ||
    item.blurStatus === "pending" ||
    item.event.visibility !== "public" ||
    !belongs(item)
  ) {
    return null;
  }
  const name = item.caption || item.filename;
  return createOgMetadata({
    title: `${name} | ${context}`,
    description,
    path: `${path}?photo=${photoId}`,
    image: `/photo/${photoId}.png`,
    imageAlt: name,
  });
}

export async function albumMetadata(
  slug: string,
  photo: unknown,
): Promise<Metadata> {
  const album = await db.query.events.findFirst({
    where: eq(events.slug, slug),
  });
  if (!album) return { title: "Event Not Found" };
  if (album.visibility !== "public") return createPageOgMetadata("private");
  const page = {
    path: `/events/${slug}`,
    context: album.name,
    description: album.description || `Photos from ${album.name}`,
  };
  return (
    (await photoMetadata(photo, page, (one) => one.eventId === album.id)) ??
    createOgMetadata({
      ...page,
      title: `${album.name} | Hack Club Photos`,
      image: `/event/${encodeURIComponent(slug)}.png`,
      imageAlt: album.name,
    })
  );
}

export async function folderMetadata(
  slug: string,
  photo: unknown,
): Promise<Metadata> {
  const folder = await db.query.series.findFirst({
    where: eq(series.slug, slug),
    with: { events: { columns: { id: true } } },
  });
  if (!folder) return { title: "Series Not Found" };
  if (folder.visibility !== "public") return createPageOgMetadata("private");
  const page = {
    path: `/series/${slug}`,
    context: folder.name,
    description: folder.description || `Photo series: ${folder.name}`,
  };
  const inside = new Set(folder.events.map((event) => event.id));
  return (
    (await photoMetadata(photo, page, (one) => inside.has(one.eventId))) ??
    createOgMetadata({
      ...page,
      title: `${folder.name} | Hack Club Photos`,
      image: `/series/${encodeURIComponent(slug)}.png`,
      imageAlt: folder.name,
    })
  );
}

const findUser = (where: ReturnType<typeof eq>) =>
  db.query.users.findFirst({ where: and(where) });

export async function userMetadata(
  username: string,
  photo: unknown,
): Promise<Metadata> {
  let user = await findUser(
    isUuid(username) ? eq(users.id, username) : eq(users.handle, username),
  );
  if (user?.migrationMode && user.migratedToUserId) {
    user = (await findUser(eq(users.id, user.migratedToUserId))) ?? user;
  }
  if (!user || user.isBanned || user.deletedAt) {
    return { title: "User Not Found" };
  }
  const { id, handle, bio } = user;
  const privacy = await db.query.facePrivacyPreferences.findFirst({
    where: eq(facePrivacyPreferences.userId, id),
    columns: { hideProfile: true },
  });
  if (privacy?.hideProfile) return createPageOgMetadata("private");
  const name = getUserDisplayName(user);
  const page = {
    path: `/users/${username}`,
    context: name,
    description: bio || `@${handle} on Hack Club Photos`,
  };
  return (
    (await photoMetadata(photo, page, (one) => one.uploadedById === id)) ??
    createOgMetadata({
      ...page,
      title: `${name}${handle ? ` (@${handle})` : ""} | Hack Club Photos`,
      image: `/user/${encodeURIComponent(username)}.png`,
      imageAlt: name,
      type: "profile",
    })
  );
}
