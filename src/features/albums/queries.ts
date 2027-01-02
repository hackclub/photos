import "server-only";
import { and, count, eq, max, sql } from "drizzle-orm";
import { bannerUrl, mediaThumbnailUrl } from "@/lib/media-urls";
import { readBlurDataURL } from "@/lib/placeholder";
import {
  canCreateEvents,
  canManageEvent,
  eventVisibleTo,
  seriesVisibleTo,
} from "@/server/auth/permissions";
import type { Viewer } from "@/server/auth/viewer";
import { db } from "@/server/db";
import { eventParticipants, media } from "@/server/db/schema";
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
  const events = await db.query.events.findMany({
    where: (event, { inArray }) =>
      and(
        eventVisibleTo(viewer),
        memberId ? inArray(event.id, joinedBy(memberId)) : undefined,
      ),
    with: { series: { columns: { name: true, slug: true } } },
  });
  const [stats, joined, photos, series] = await Promise.all([
    db
      .select({
        eventId: media.eventId,
        photoCount: count(),
        lastActivityAt: max(media.uploadedAt),
      })
      .from(media)
      .groupBy(media.eventId),
    viewer ? joinedBy(viewer.id) : [],
    latestPhotosByEvent(events.map((event) => event.id)),
    memberId
      ? []
      : db.query.series.findMany({ where: () => seriesVisibleTo(viewer) }),
  ]);
  const statsOf = new Map(stats.map((row) => [row.eventId, row]));
  const joinedIds = new Set(joined.map((row) => row.id));

  const albums = events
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

  const folders = series.map((folder): FolderCard => {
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
