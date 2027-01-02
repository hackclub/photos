import "server-only";
import { and, count, desc, eq, inArray, or, sql } from "drizzle-orm";
import { notUnderReview } from "@/features/gallery/queries";
import { mediaThumbnailUrl } from "@/lib/media-urls";
import { eventVisibleTo, visibleEventIds } from "@/server/auth/permissions";
import type { Viewer } from "@/server/auth/viewer";
import { db } from "@/server/db";
import { events, media } from "@/server/db/schema";
import { defineQuery, nothing } from "@/server/query";

const MAX_PHOTOS = 5_000;
const MAX_ALBUMS = 500;
const PER_ALBUM = 9;

/** Broken GPS tags say NaN, or a spot in the sea off Ghana. */
const isSomewhere = ({
  latitude,
  longitude,
}: Pick<typeof media | typeof events, "latitude" | "longitude">) =>
  sql`abs(${latitude}) <= 90 and abs(${longitude}) <= 180 and not (${latitude} = 0 and ${longitude} = 0)`;

const round = (degrees: number | null) =>
  Math.round((degrees ?? 0) * 1e6) / 1e6;

export async function getMapPoints(viewer: Viewer | null) {
  const rows = await db
    .select({
      id: media.id,
      eventId: media.eventId,
      mimeType: media.mimeType,
      blurStatus: media.blurStatus,
      latitude: media.latitude,
      longitude: media.longitude,
    })
    .from(media)
    .where(
      and(
        inArray(media.eventId, visibleEventIds(viewer)),
        notUnderReview,
        isSomewhere(media),
      ),
    )
    .orderBy(desc(media.uploadedAt))
    .limit(MAX_PHOTOS);
  const photos = rows.map((row) => ({
    id: row.id,
    albumId: row.eventId,
    lng: round(row.longitude),
    lat: round(row.latitude),
    src: mediaThumbnailUrl(row.id, "sm", row.blurStatus),
    isVideo: row.mimeType.startsWith("video/"),
  }));

  // Albums that don't say where they were are where their photos are.
  const firstPhoto = new Map(photos.toReversed().map((p) => [p.albumId, p]));
  const places = await db
    .select({
      id: events.id,
      name: events.name,
      slug: events.slug,
      city: events.locationCity,
      country: events.locationCountry,
      lat: events.latitude,
      lng: events.longitude,
      placed: sql<boolean>`coalesce(${isSomewhere(events)}, false)`,
      photoCount: count(media.id),
      newest: sql<
        { id: string; blur: string | null; video: boolean }[]
      >`(select json_agg(p) from (
        select m.id, m.blur_status as blur, m.mime_type like 'video/%' as video
        from media m
        where m.event_id = ${events.id} and m.blur_status is distinct from 'pending'
        order by m.uploaded_at desc limit ${PER_ALBUM}
      ) p)`,
    })
    .from(events)
    .innerJoin(media, eq(media.eventId, events.id))
    .where(
      and(
        eventVisibleTo(viewer),
        or(
          isSomewhere(events),
          firstPhoto.size
            ? inArray(events.id, [...firstPhoto.keys()])
            : undefined,
        ),
      ),
    )
    .groupBy(events.id)
    .orderBy(desc(events.createdAt))
    .limit(MAX_ALBUMS);

  const albums = places.flatMap(({ placed, newest, lat, lng, ...album }) => {
    const spot = placed
      ? { lat: round(lat), lng: round(lng) }
      : firstPhoto.get(album.id);
    if (!spot || !newest) return [];
    return {
      ...album,
      lat: spot.lat,
      lng: spot.lng,
      photos: newest.map((photo) => ({
        id: photo.id,
        src: mediaThumbnailUrl(photo.id, "sm", photo.blur),
      })),
    };
  });
  return { photos, albums };
}

export type MapPoints = Awaited<ReturnType<typeof getMapPoints>>;
export type MapAlbum = MapPoints["albums"][number];

export const mapQueries = {
  map: defineQuery(nothing, getMapPoints),
};
export type MapPhoto = MapPoints["photos"][number];
