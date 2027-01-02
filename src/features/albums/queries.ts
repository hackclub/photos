import { count, eq, inArray, sql } from "drizzle-orm";
import { getMediaThumbnailUrl } from "@/lib/media-urls";
import { readBlurDataURL } from "@/lib/placeholder";
import {
  can,
  getAccessibleEventIds,
  getUserContext,
} from "@/server/auth/policy";
import { getSession } from "@/server/auth/session";
import { db } from "@/server/db";
import { eventParticipants, media } from "@/server/db/schema";
import { getAssetProxyUrl } from "@/server/media/storage";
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
  cover: string | null;
  coverBlurDataURL?: string | null;
  /** The cover, then a few more to flip through. */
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
  cover: string | null;
  coverBlurDataURL?: string | null;
  previews: AlbumPreview[];
  albumCount: number;
};

const PREVIEWS = 5;

/** The newest viewable photos of each album, newest first. */
export async function latestPhotosByEvent(eventIds: string[], most = PREVIEWS) {
  const byEvent = new Map<string, AlbumPreview[]>();
  if (eventIds.length === 0) return byEvent;
  const rows = (await db.execute(sql`
    select p.* from unnest(array[${sql.join(
      eventIds.map((id) => sql`${id}`),
      sql`, `,
    )}]::uuid[]) as e(id)
    cross join lateral (
      select m.id, m.event_id, m.blur_status, m.width, m.height,
        m.metadata->>'blurDataURL' as blur_data_url,
        m.metadata->>'placeholderTag' as placeholder_tag
      from ${media} m
      where m.event_id = e.id
        and m.mime_type like 'image/%'
        and (m.blur_status is null or m.blur_status <> 'pending')
      order by m.uploaded_at desc
      limit ${most}
    ) p
  `)) as unknown as {
    id: string;
    event_id: string;
    blur_status: string | null;
    width: number | null;
    height: number | null;
    blur_data_url: string | null;
    placeholder_tag: string | null;
  }[];
  for (const row of rows) {
    const list = byEvent.get(row.event_id) ?? [];
    list.push({
      id: row.id,
      src: getMediaThumbnailUrl(row.id, "sm", null, row.blur_status ?? "none"),
      ratio: row.width && row.height ? row.width / row.height : undefined,
      blurDataURL: readBlurDataURL(
        {
          blurDataURL: row.blur_data_url,
          placeholderTag: row.placeholder_tag,
        },
        row.blur_status,
      ),
    });
    byEvent.set(row.event_id, list);
  }
  return byEvent;
}

export async function getAlbumsAndFolders(): Promise<{
  albums: AlbumCard[];
  folders: FolderCard[];
  canCreate: boolean;
}> {
  const session = await getSession();
  const ctx = await getUserContext(session?.id);
  if (ctx?.isBanned) return { albums: [], folders: [], canCreate: false };

  const allEvents = await db.query.events.findMany({
    with: { series: true },
  });
  const accessible = await getAccessibleEventIds(ctx?.id, allEvents);
  const events = allEvents.filter((event) => accessible.has(event.id));
  const eventIds = events.map((event) => event.id);

  const [counts, memberships, latest] = await Promise.all([
    eventIds.length
      ? db
          .select({
            eventId: media.eventId,
            value: count(),
            lastActivityAt: sql<string | null>`max(${media.uploadedAt})`,
          })
          .from(media)
          .where(inArray(media.eventId, eventIds))
          .groupBy(media.eventId)
      : Promise.resolve([]),
    ctx
      ? db
          .select({ eventId: eventParticipants.eventId })
          .from(eventParticipants)
          .where(eq(eventParticipants.userId, ctx.id))
      : Promise.resolve([]),
    latestPhotosByEvent(eventIds),
  ]);
  const countMap = new Map(counts.map((row) => [row.eventId, row.value]));
  const activityMap = new Map(
    counts.map((row) => [
      row.eventId,
      row.lastActivityAt ? new Date(row.lastActivityAt).toISOString() : null,
    ]),
  );
  const memberSet = new Set(memberships.map((row) => row.eventId));

  const adminEventIds = new Set<string>();
  if (ctx) {
    for (const admin of ctx.eventAdmins) adminEventIds.add(admin.eventId);
    for (const event of events) {
      if (
        ctx.isGlobalAdmin ||
        ctx.seriesAdmins.some((admin) => admin.seriesId === event.seriesId)
      ) {
        adminEventIds.add(event.id);
      }
    }
  }

  const previewsFor = (event: (typeof events)[number]): AlbumPreview[] => {
    const photos = latest.get(event.id) ?? [];
    return event.bannerS3Key
      ? [
          { src: getAssetProxyUrl("event-banner", event.id, true) },
          ...photos.slice(0, PREVIEWS - 1),
        ]
      : photos;
  };

  const albums: AlbumCard[] = events
    .map((event) => ({ event, previews: previewsFor(event) }))
    .map(({ event, previews }) => ({
      id: event.id,
      name: event.name,
      slug: event.slug,
      eventDate: event.eventDate ? event.eventDate.toISOString() : null,
      location:
        [event.locationCity, event.locationCountry]
          .filter(Boolean)
          .join(", ") || event.location,
      cover: previews[0]?.src ?? null,
      coverBlurDataURL: previews[0]?.blurDataURL ?? null,
      previews,
      photoCount: countMap.get(event.id) ?? 0,
      lastActivityAt: activityMap.get(event.id) ?? null,
      visibility: event.visibility,
      folder: event.series
        ? { name: event.series.name, slug: event.series.slug }
        : null,
      isMember: memberSet.has(event.id),
      isAdmin: adminEventIds.has(event.id),
    }))
    .sort(compareAlbums);

  const allSeries = await db.query.series.findMany();
  const visibleSeries = (
    await Promise.all(
      allSeries.map(async (item) =>
        (await can(ctx, "view", "series", item)) ? item : null,
      ),
    )
  ).filter((item): item is (typeof allSeries)[number] => item !== null);

  const folders: FolderCard[] = visibleSeries.map((item) => {
    const inside = albums.filter((album) => album.folder?.slug === item.slug);
    // One print from each album, so a folder looks like what's inside it.
    const previews: AlbumPreview[] = [
      ...(item.bannerS3Key
        ? [{ src: getAssetProxyUrl("series-banner", item.id) }]
        : []),
      ...inside.flatMap((album) => album.previews.slice(0, 1)),
    ].slice(0, PREVIEWS);
    return {
      id: item.id,
      name: item.name,
      slug: item.slug,
      description: item.description,
      cover: previews[0]?.src ?? null,
      coverBlurDataURL: previews[0]?.blurDataURL ?? null,
      previews,
      albumCount: inside.length,
    };
  });

  const canCreate = Boolean(
    ctx && (ctx.isGlobalAdmin || ctx.seriesAdmins.length > 0),
  );
  return { albums, folders, canCreate };
}
