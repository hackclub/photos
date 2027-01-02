import "server-only";
import { and, count, eq, max, sql } from "drizzle-orm";
import { bannerUrl, mediaThumbnailUrl } from "@/lib/media-urls";
import { readBlurDataURL } from "@/lib/placeholder";
import { publicUserColumns, toPublicUser } from "@/lib/user-display";
import {
  canCreateEvents,
  canManageEvent,
  canManageSeries,
  canViewEvent,
  canViewSeries,
  eventVisibleTo,
  seriesVisibleTo,
} from "@/server/auth/permissions";
import type { Viewer } from "@/server/auth/viewer";
import { db } from "@/server/db";
import { eventParticipants, events, media, series } from "@/server/db/schema";
import { compareAlbums } from "./album-order";

export type AlbumPreview = {
  /** Missing for banners, which aren't photos in the album. */
  id?: string;
  src: string;
  /** Width by height, for photos. */
  ratio?: number;
  blurDataURL?: string | null;
};

export type AlbumCard = {
  id: string;
  name: string;
  slug: string;
  eventDate: string | null;
  location: string | null;
  /** The cover first, then a few more to flip through. */
  previews: AlbumPreview[];
  photoCount: number;
  lastActivityAt: string | null;
  visibility: "public" | "auth_required" | "unlisted";
  folder: { name: string; slug: string } | null;
  isMember: boolean;
  isAdmin: boolean;
};

export type FolderCard = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  previews: AlbumPreview[];
  albumCount: number;
};

const PREVIEWS = 5;

/** The newest photos of each album that aren't under review. */
export async function latestPhotosByEvent(eventIds: string[], most = PREVIEWS) {
  if (eventIds.length === 0) return new Map<string, AlbumPreview[]>();
  const rows = await db.execute<{
    id: string;
    event_id: string;
    blur_status: string | null;
    width: number | null;
    height: number | null;
    preview: unknown;
  }>(sql`
    select p.* from unnest(${sql.param(eventIds)}::uuid[]) as e(id)
    cross join lateral (
      select m.id, m.event_id, m.blur_status, m.width, m.height,
        jsonb_build_object(
          'blurDataURL', m.metadata->'blurDataURL',
          'placeholderTag', m.metadata->'placeholderTag'
        ) as preview
      from ${media} m
      where m.event_id = e.id
        and m.mime_type like 'image/%'
        and m.blur_status is distinct from 'pending'
      order by m.uploaded_at desc nulls last
      limit ${most}
    ) p`);
  const byEvent = Map.groupBy([...rows], (row) => row.event_id);
  return new Map(
    [...byEvent].map(([eventId, photos]) => [
      eventId,
      photos.map(
        (photo): AlbumPreview => ({
          id: photo.id,
          src: mediaThumbnailUrl(photo.id, "sm", photo.blur_status),
          ratio:
            photo.width && photo.height
              ? photo.width / photo.height
              : undefined,
          blurDataURL: readBlurDataURL(photo.preview, photo.blur_status),
        }),
      ),
    ]),
  );
}

export const placeOf = (event: {
  locationCity: string | null;
  locationCountry: string | null;
  location: string | null;
}) =>
  [event.locationCity, event.locationCountry].filter(Boolean).join(", ") ||
  event.location;

/** Every album and folder this person may open, or those of one member. */
export async function getAlbumsAndFolders(
  viewer: Viewer | null,
  { memberId }: { memberId?: string } = {},
) {
  const joinedBy = (userId: string) =>
    db
      .select({ id: eventParticipants.eventId })
      .from(eventParticipants)
      .where(eq(eventParticipants.userId, userId));
  const rows = await db.query.events.findMany({
    where: (event, { inArray }) =>
      and(
        eventVisibleTo(viewer),
        memberId ? inArray(event.id, joinedBy(memberId)) : undefined,
      ),
    with: { series: { columns: { name: true, slug: true } } },
  });
  const [stats, joined, photos, allFolders] = await Promise.all([
    db
      .select({
        eventId: media.eventId,
        photoCount: count(),
        lastActivityAt: max(media.uploadedAt),
      })
      .from(media)
      .groupBy(media.eventId),
    viewer ? joinedBy(viewer.id) : [],
    latestPhotosByEvent(rows.map((event) => event.id)),
    memberId
      ? []
      : db.query.series.findMany({ where: () => seriesVisibleTo(viewer) }),
  ]);
  const statsOf = new Map(stats.map((row) => [row.eventId, row]));
  const joinedIds = new Set(joined.map((row) => row.id));

  const albums = rows
    .map((event): AlbumCard => {
      const banner = event.bannerS3Key
        ? [{ src: bannerUrl("event-banner", event.id, true) }]
        : [];
      const { photoCount = 0, lastActivityAt } = statsOf.get(event.id) ?? {};
      return {
        id: event.id,
        name: event.name,
        slug: event.slug,
        eventDate: event.eventDate?.toISOString() ?? null,
        location: placeOf(event),
        previews: [...banner, ...(photos.get(event.id) ?? [])].slice(
          0,
          PREVIEWS,
        ),
        photoCount,
        lastActivityAt: lastActivityAt?.toISOString() ?? null,
        visibility: event.visibility,
        folder: event.series,
        isMember: joinedIds.has(event.id),
        isAdmin: canManageEvent(viewer, event),
      };
    })
    .sort(compareAlbums);

  const folders = allFolders.map((folder): FolderCard => {
    const inside = albums.filter((album) => album.folder?.slug === folder.slug);
    const banner = folder.bannerS3Key
      ? [{ src: bannerUrl("series-banner", folder.id) }]
      : [];
    return {
      id: folder.id,
      name: folder.name,
      slug: folder.slug,
      description: folder.description,
      // One print from each album, so a folder looks like what's inside it.
      previews: [
        ...banner,
        ...inside.flatMap((album) => album.previews.slice(0, 1)),
      ].slice(0, PREVIEWS),
      albumCount: inside.length,
    };
  });
  return { albums, folders, canCreate: canCreateEvents(viewer) };
}

const MAX_MEMBERS = 500;

/** One album's page, or null if it isn't there for this person. */
export async function getAlbumPage(viewer: Viewer | null, slug: string) {
  const event = await db.query.events.findFirst({
    where: eq(events.slug, slug),
    with: { series: { columns: { name: true, slug: true } } },
  });
  if (!event || !(await canViewEvent(viewer, event))) return null;
  const inAlbum = eq(media.eventId, event.id);
  const isIn = eq(eventParticipants.eventId, event.id);
  const [members, memberCount, photoCount, myPhotoCount, joined] =
    await Promise.all([
      db.query.eventParticipants.findMany({
        where: isIn,
        columns: {},
        limit: MAX_MEMBERS,
        with: { user: { columns: publicUserColumns } },
      }),
      db.$count(eventParticipants, isIn),
      db.$count(media, inAlbum),
      viewer
        ? db.$count(media, and(inAlbum, eq(media.uploadedById, viewer.id)))
        : 0,
      viewer
        ? db.$count(
            eventParticipants,
            and(isIn, eq(eventParticipants.userId, viewer.id)),
          )
        : 0,
    ]);
  return {
    id: event.id,
    name: event.name,
    slug: event.slug,
    description: event.description,
    bannerUrl: event.bannerS3Key ? bannerUrl("event-banner", event.id) : null,
    eventDate: event.eventDate?.toISOString() ?? null,
    location: placeOf(event),
    visibility: event.visibility,
    requiresInvite: event.requiresInvite,
    folder: event.series,
    members: members.map((member) => toPublicUser(member.user)),
    memberCount,
    photoCount,
    myPhotoCount,
    isMember: joined > 0,
    canEdit: canManageEvent(viewer, event),
  };
}
export type AlbumPage = NonNullable<Awaited<ReturnType<typeof getAlbumPage>>>;

export async function getFolderPage(viewer: Viewer | null, slug: string) {
  const folder = await db.query.series.findFirst({
    where: eq(series.slug, slug),
  });
  if (!folder || !(await canViewSeries(viewer, folder))) return null;
  const { albums } = await getAlbumsAndFolders(viewer);
  return {
    id: folder.id,
    name: folder.name,
    slug: folder.slug,
    description: folder.description,
    visibility: folder.visibility,
    bannerUrl: folder.bannerS3Key
      ? bannerUrl("series-banner", folder.id)
      : null,
    albums: albums.filter((album) => album.folder?.slug === folder.slug),
    canEdit: canManageSeries(viewer, folder),
  };
}
