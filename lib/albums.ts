import { count, eq, inArray, sql } from "drizzle-orm";
import { compareAlbums } from "@/lib/album-order";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { eventParticipants, media } from "@/lib/db/schema";
import { readBlurDataURL } from "@/lib/media/placeholder";
import { getAssetProxyUrl } from "@/lib/media/s3";
import { getMediaThumbnailUrl } from "@/lib/media/urls";
import { can, getAccessibleEventIds, getUserContext } from "@/lib/policy";

export type AlbumCard = {
  id: string;
  name: string;
  slug: string;
  eventDate: string | null;
  location: string | null;
  cover: string | null;
  coverBlurDataURL?: string | null;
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
  albumCount: number;
};

/** The newest viewable photo of each album, used as its cover. */
async function latestPhotoByEvent(eventIds: string[]) {
  if (eventIds.length === 0)
    return new Map<
      string,
      { id: string; blurStatus: string | null; blurDataURL: string | null }
    >();
  const rows = (await db.execute(sql`
    select distinct on (event_id) id, event_id, blur_status,
      metadata->>'blurDataURL' as blur_data_url,
      metadata->>'placeholderTag' as placeholder_tag
    from ${media}
    where event_id in (${sql.join(
      eventIds.map((id) => sql`${id}`),
      sql`, `,
    )})
      and mime_type like 'image/%'
      and (blur_status is null or blur_status <> 'pending')
    order by event_id, uploaded_at desc
  `)) as unknown as {
    id: string;
    event_id: string;
    blur_status: string | null;
    blur_data_url: string | null;
    placeholder_tag: string | null;
  }[];
  return new Map(
    rows.map((row) => [
      row.event_id,
      {
        id: row.id,
        blurStatus: row.blur_status,
        blurDataURL: readBlurDataURL(
          {
            blurDataURL: row.blur_data_url,
            placeholderTag: row.placeholder_tag,
          },
          row.blur_status,
        ),
      },
    ]),
  );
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
    latestPhotoByEvent(eventIds),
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

  const coverFor = (event: (typeof events)[number]) => {
    if (event.bannerS3Key) return getAssetProxyUrl("event-banner", event.id);
    const photo = latest.get(event.id);
    return photo
      ? getMediaThumbnailUrl(photo.id, "sm", null, photo.blurStatus ?? "none")
      : null;
  };

  const albums: AlbumCard[] = events
    .map((event) => ({
      id: event.id,
      name: event.name,
      slug: event.slug,
      eventDate: event.eventDate ? event.eventDate.toISOString() : null,
      location:
        [event.locationCity, event.locationCountry]
          .filter(Boolean)
          .join(", ") || event.location,
      cover: coverFor(event),
      coverBlurDataURL: event.bannerS3Key
        ? null
        : (latest.get(event.id)?.blurDataURL ?? null),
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
    return {
      id: item.id,
      name: item.name,
      slug: item.slug,
      description: item.description,
      cover:
        (item.bannerS3Key
          ? getAssetProxyUrl("series-banner", item.id)
          : inside.find((album) => album.cover)?.cover) ?? null,
      coverBlurDataURL: item.bannerS3Key
        ? null
        : (inside.find((album) => album.cover)?.coverBlurDataURL ?? null),
      albumCount: inside.length,
    };
  });

  const canCreate = Boolean(
    ctx && (ctx.isGlobalAdmin || ctx.seriesAdmins.length > 0),
  );
  return { albums, folders, canCreate };
}
