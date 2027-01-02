import "server-only";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { validCoordinates } from "@/lib/metadata-quality";
import { publicUserColumns, toPublicUser } from "@/lib/user-display";
import { withoutLocation } from "@/lib/without-location";
import type { Viewer } from "@/server/auth/viewer";
import { db } from "@/server/db";
import {
  commentLikes,
  eventParticipants,
  faceMatchSuggestions,
  media,
  mediaComments,
  mediaLikes,
  mediaMentions,
  shareLinks,
} from "@/server/db/schema";
import { visibleMedia } from "@/server/media/access";
import { defineQuery } from "@/server/query";

type Exif = Record<string, unknown>;

/** Cameras write names like `FNumber`, and our own reader writes `fNumber`. */
const read = (exif: Exif, name: string) =>
  exif[name] ?? exif[name[0].toLowerCase() + name.slice(1)];

const text = (value: unknown) =>
  typeof value === "string" ? value.trim() || null : null;

function describeCamera(exif: Exif) {
  const make = text(read(exif, "Make"));
  const model = text(read(exif, "Model"));
  // "Canon Canon EOS R6" says it twice.
  return make && model && !model.toLowerCase().startsWith(make.toLowerCase())
    ? `${make} ${model}`
    : (model ?? make);
}

function describeSettings(exif: Exif) {
  const number = (name: string) => {
    const value = read(exif, name);
    return typeof value === "number" && value > 0 ? value : null;
  };
  const aperture = number("FNumber");
  const shutter = number("ExposureTime");
  const zoom = number("FocalLength");
  const iso = number("ISO") ?? (exif.iso as number | undefined);
  return [
    { label: "Aperture", value: aperture && `f/${aperture.toFixed(1)}` },
    {
      label: "Shutter",
      value:
        shutter &&
        (shutter >= 1
          ? `${shutter.toFixed(1)}s`
          : `1/${Math.round(1 / shutter)}s`),
    },
    { label: "Zoom", value: zoom && `${Math.round(zoom)}mm` },
    { label: "ISO", value: iso ? String(iso) : null },
  ].filter((part): part is { label: string; value: string } =>
    Boolean(part.value),
  );
}

async function findLikes(viewer: Viewer | null, mediaId: string) {
  const [row] = await db
    .select({
      likeCount: sql<number>`count(*)`.mapWith(Number),
      liked: sql<boolean>`coalesce(bool_or(${mediaLikes.userId} = ${viewer?.id ?? null}::uuid), false)`,
    })
    .from(mediaLikes)
    .where(eq(mediaLikes.mediaId, mediaId));
  return row;
}

async function findComments(viewer: Viewer | null, mediaId: string) {
  const columns = { id: true, content: true, createdAt: true } as const;
  const user = { columns: publicUserColumns } as const;
  const extras = {
    likeCount:
      sql<number>`(select count(*) from ${commentLikes} l where l.comment_id = ${mediaComments.id})`
        .mapWith(Number)
        .as("like_count"),
    hasLiked:
      sql<boolean>`exists (select 1 from ${commentLikes} l where l.comment_id = ${mediaComments.id} and l.user_id = ${viewer?.id ?? null}::uuid)`.as(
        "has_liked",
      ),
  };
  const rows = await db.query.mediaComments.findMany({
    where: and(
      eq(mediaComments.mediaId, mediaId),
      isNull(mediaComments.parentCommentId),
    ),
    columns,
    extras,
    orderBy: [desc(mediaComments.createdAt)],
    limit: 200,
    with: {
      user,
      replies: {
        columns,
        extras,
        with: { user },
        orderBy: [desc(mediaComments.createdAt)],
        limit: 100,
      },
    },
  });
  const show = (row: Omit<(typeof rows)[number], "replies">) => ({
    id: row.id,
    content: row.content,
    createdAt: row.createdAt.toISOString(),
    user: toPublicUser(row.user),
    likeCount: row.likeCount,
    hasLiked: row.hasLiked,
  });
  return rows.map((row) => ({
    ...show(row),
    replies: row.replies.map((reply) => ({ ...show(reply), replies: [] })),
  }));
}

/** Everyone tagged, and the faces we think we know. */
async function findPeople(viewer: Viewer | null, mediaId: string) {
  const [tagged, pending] = await Promise.all([
    db.query.mediaMentions.findMany({
      where: eq(mediaMentions.mediaId, mediaId),
      columns: {},
      with: { user: { columns: publicUserColumns } },
    }),
    db.query.faceMatchSuggestions.findMany({
      where: and(
        eq(faceMatchSuggestions.mediaId, mediaId),
        eq(faceMatchSuggestions.status, "pending"),
      ),
      columns: { id: true },
      with: {
        user: {
          columns: publicUserColumns,
          with: {
            facePrivacyPreference: {
              columns: { hideAiSuggestions: true, hideMentions: true },
            },
          },
        },
      },
    }),
  ]);
  const people = tagged.map((row) => toPublicUser(row.user));
  const known = new Set(people.map((person) => person.id));
  const suggestions = pending
    .filter(({ user }) => {
      if (known.has(user.id)) return false;
      const privacy = user.facePrivacyPreference;
      return (
        user.id === viewer?.id ||
        !(privacy?.hideAiSuggestions || privacy?.hideMentions)
      );
    })
    .map(({ id, user }) => ({
      id,
      user: toPublicUser(user),
      canConfirm: user.id === viewer?.id,
    }));
  return { people, suggestions };
}

/** People from the same album, so tagging is usually one tap. */
async function findAlbumPeople(eventId: string) {
  const rows = await db.query.eventParticipants.findMany({
    where: eq(eventParticipants.eventId, eventId),
    orderBy: [asc(eventParticipants.joinedAt)],
    columns: {},
    limit: 24,
    with: { user: { columns: publicUserColumns } },
  });
  return rows.map((row) => toPublicUser(row.user));
}

/** Everything the viewer shows next to a photo. */
async function getPhotoInfo(viewer: Viewer | null, mediaId: string) {
  const item = await visibleMedia(viewer, mediaId);
  const mine = viewer?.isGlobalAdmin || viewer?.id === item.uploadedById;
  const [details, likes, comments, people, around] = await Promise.all([
    db.query.media.findFirst({
      where: eq(media.id, mediaId),
      columns: { exifData: true },
    }),
    findLikes(viewer, mediaId),
    findComments(viewer, mediaId),
    findPeople(viewer, mediaId),
    viewer ? findAlbumPeople(item.eventId) : [],
  ]);
  const all = details?.exifData ?? {};
  const exif = mine ? all : withoutLocation(all);
  const placed = validCoordinates(exif.gpsLatitude, exif.gpsLongitude);
  return {
    ...likes,
    ...people,
    comments,
    around,
    camera: describeCamera(exif),
    lens: text(read(exif, "LensModel")),
    settings: describeSettings(exif),
    lat: placed ? (exif.gpsLatitude as number) : null,
    lng: placed ? (exif.gpsLongitude as number) : null,
  };
}

export type PhotoInfo = Awaited<ReturnType<typeof getPhotoInfo>>;
export type PhotoComment = PhotoInfo["comments"][number];

/** What a share link leads to, or null. Anyone with the link may see it. */
export async function getSharedMedia(token: string) {
  const link = await db.query.shareLinks.findFirst({
    where: and(eq(shareLinks.token, token), eq(shareLinks.isRevoked, false)),
    with: {
      createdBy: { columns: { ...publicUserColumns, isBanned: true } },
      media: {
        with: {
          uploadedBy: { columns: publicUserColumns },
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
    },
  });
  if (
    !link ||
    link.createdBy.isBanned ||
    !link.media.event.allowPublicSharing ||
    link.media.blurStatus === "pending"
  ) {
    return null;
  }
  return {
    token,
    type: link.type,
    media: link.media,
    createdBy: toPublicUser(link.createdBy),
  };
}

export const photoQueries = {
  photoInfo: defineQuery(z.guid(), getPhotoInfo),
  likes: defineQuery(z.guid(), async (viewer, mediaId) => {
    await visibleMedia(viewer, mediaId);
    return findLikes(viewer, mediaId);
  }),
};
