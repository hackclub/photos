"use server";
import {
  and,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { getSession } from "@/server/auth/session";
import { db } from "@/server/db";
import { events, media } from "@/server/db/schema";
import { logger } from "@/server/logger";
import { getMediaThumbnailUrl, signMediaAccess } from "@/lib/media-urls";
import { getAccessibleEventIds, getUserContext } from "@/server/auth/policy";
/**
 * Compact payload for the interactive map. Photos are tuples to keep the
 * JSON small; thumbnail URLs are rebuilt client-side from the signature.
 * Photo tuple: [id, lng, lat, eventIdx, thumbSig, isVideo(0|1), filename]
 * Event photo tuple: [id, thumbSig, isVideo(0|1), filename]
 */
export type MapPhotoTuple = [
  string,
  number,
  number,
  number,
  string,
  0 | 1,
  string,
];
export type MapEventPhotoTuple = [string, string, 0 | 1, string];
export type MapEventMeta = {
  id: string;
  name: string;
  slug: string;
  isPublic: boolean;
};
export type MapAlbum = MapEventMeta & {
  city: string | null;
  country: string | null;
  lat: number;
  lng: number;
  photoCount: number;
  /** Signed `sm` thumbnail of the newest viewable image, or null. */
  cover: string | null;
  photos: MapEventPhotoTuple[];
};
export type MapPoints = {
  events: MapEventMeta[];
  photos: MapPhotoTuple[];
  albums: MapAlbum[];
};

const MAP_PHOTO_CAP = 5_000;

export async function getMapPoints(): Promise<
  { success: true; data: MapPoints } | { success: false; error: string }
> {
  try {
    const session = await getSession();
    const user = await getUserContext(session?.id);
    if (user?.isBanned) {
      return { success: true, data: { events: [], photos: [], albums: [] } };
    }
    const allEvents = await db.query.events.findMany({
      columns: { id: true, visibility: true, seriesId: true },
    });
    const accessible = await getAccessibleEventIds(user?.id, allEvents);
    const accessibleIds = [...accessible];
    if (accessibleIds.length === 0) {
      return { success: true, data: { events: [], photos: [], albums: [] } };
    }
    const rows = await db
      .select({
        id: media.id,
        filename: media.filename,
        mimeType: media.mimeType,
        latitude: media.latitude,
        longitude: media.longitude,
        eventId: media.eventId,
        eventName: events.name,
        eventSlug: events.slug,
        eventVisibility: events.visibility,
        eventSeriesId: events.seriesId,
      })
      .from(media)
      .innerJoin(events, eq(media.eventId, events.id))
      .where(
        and(
          inArray(media.eventId, accessibleIds),
          isNotNull(media.latitude),
          isNotNull(media.longitude),
          or(isNull(media.blurStatus), ne(media.blurStatus, "pending")),
          // Coordinates outside the real world are bad EXIF, not map points.
          sql`abs(${media.latitude}) <= 90 and abs(${media.longitude}) <= 180`,
          sql`not (${media.latitude} = 0 and ${media.longitude} = 0)`,
        ),
      )
      .orderBy(desc(media.uploadedAt))
      .limit(MAP_PHOTO_CAP);
    const eventIdx = new Map<string, number>();
    const eventMetas: MapEventMeta[] = [];
    const photos: MapPhotoTuple[] = [];
    for (const row of rows) {
      const lat = Number(row.latitude);
      const lng = Number(row.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      let idx = eventIdx.get(row.eventId);
      if (idx === undefined) {
        idx = eventMetas.length;
        eventIdx.set(row.eventId, idx);
        eventMetas.push({
          id: row.eventId,
          name: row.eventName,
          slug: row.eventSlug,
          isPublic: row.eventVisibility === "public",
        });
      }
      photos.push([
        row.id,
        Math.round(lng * 1e6) / 1e6,
        Math.round(lat * 1e6) / 1e6,
        idx,
        signMediaAccess(row.id, "thumbnail", "sm", null),
        row.mimeType.startsWith("video/") ? 1 : 0,
        row.filename,
      ]);
    }

    const locEvents = await db.query.events.findMany({
      where: and(
        inArray(events.id, accessibleIds),
        isNotNull(events.latitude),
        isNotNull(events.longitude),
        sql`abs(${events.latitude}) <= 90 and abs(${events.longitude}) <= 180`,
        sql`not (${events.latitude} = 0 and ${events.longitude} = 0)`,
      ),
      columns: {
        id: true,
        name: true,
        slug: true,
        locationCity: true,
        locationCountry: true,
        latitude: true,
        longitude: true,
        visibility: true,
        seriesId: true,
      },
      with: {
        media: {
          where: or(isNull(media.blurStatus), ne(media.blurStatus, "pending")),
          columns: { id: true, filename: true, mimeType: true },
          orderBy: [desc(media.uploadedAt)],
          limit: 9,
        },
      },
      orderBy: [desc(events.createdAt)],
      limit: 500,
    });
    const ids = locEvents.map((e) => e.id);
    const counts =
      ids.length > 0
        ? await db
            .select({ eventId: media.eventId, count: count() })
            .from(media)
            .where(inArray(media.eventId, ids))
            .groupBy(media.eventId)
        : [];
    const countById = new Map(counts.map((c) => [c.eventId, c.count]));
    const coverRows =
      ids.length > 0
        ? ((await db.execute(sql`
            select distinct on (event_id) id, event_id
            from ${media}
            where event_id in (${sql.join(
              ids.map((id) => sql`${id}`),
              sql`, `,
            )})
              and mime_type like 'image/%'
              and (blur_status is null or blur_status <> 'pending')
            order by event_id, uploaded_at desc
          `)) as unknown as { id: string; event_id: string }[])
        : [];
    const coverById = new Map(coverRows.map((r) => [r.event_id, r.id]));
    const albums: MapAlbum[] = [];
    for (const e of locEvents) {
      const lat = Number(e.latitude);
      const lng = Number(e.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      if (e.media.length === 0) continue;
      albums.push({
        id: e.id,
        name: e.name,
        slug: e.slug,
        isPublic: e.visibility === "public",
        city: e.locationCity,
        country: e.locationCountry,
        lat,
        lng,
        photoCount: countById.get(e.id) ?? e.media.length,
        cover: coverById.has(e.id)
          ? getMediaThumbnailUrl(
              coverById.get(e.id) as string,
              "sm",
              null,
              "none",
            )
          : null,
        photos: e.media.map((m) => [
          m.id,
          signMediaAccess(m.id, "thumbnail", "sm", null),
          m.mimeType.startsWith("video/") ? 1 : 0,
          m.filename,
        ]),
      });
    }
    return {
      success: true,
      data: { events: eventMetas, photos, albums },
    };
  } catch (error) {
    logger.error("Error fetching map points:", error);
    return { success: false, error: "Failed to fetch map data" };
  }
}
