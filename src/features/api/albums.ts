import "server-only";
import {
  and,
  countDistinct,
  desc,
  eq,
  getTableColumns,
  ilike,
  or,
  sql,
} from "drizzle-orm";
import { APP_URL } from "@/lib/constants";
import { bannerUrl } from "@/lib/media-urls";
import type { ApiKeyAuth } from "@/server/auth/api-key";
import { db } from "@/server/db";
import { eventParticipants, events, series } from "@/server/db/schema";
import { ensure } from "@/server/errors";
import { escapeLike } from "@/server/query";

type Key = Pick<ApiKeyAuth, "isAdmin">;

const counted = {
  ...getTableColumns(events),
  photoCount:
    sql<number>`(select count(*) from media m where m.event_id = ${events.id} and m.mime_type like 'image/%')`.mapWith(
      Number,
    ),
  videoCount:
    sql<number>`(select count(*) from media m where m.event_id = ${events.id} and m.mime_type like 'video/%')`.mapWith(
      Number,
    ),
};

const selectEvents = (where: ReturnType<typeof and>) =>
  db
    .select(counted)
    .from(events)
    .where(where)
    .orderBy(sql`${events.eventDate} desc nulls last`);

type Event = Awaited<ReturnType<typeof selectEvents>>[number];

const toApiEvent = (event: Event, { isAdmin }: Key) => ({
  id: event.id,
  name: event.name,
  slug: event.slug,
  description: event.description,
  eventDate: event.eventDate,
  location: event.location,
  locationCity: event.locationCity,
  locationCountry: event.locationCountry,
  latitude: event.latitude,
  longitude: event.longitude,
  visibility: event.visibility,
  createdAt: event.createdAt,
  photoCount: event.photoCount,
  videoCount: event.videoCount,
  bannerUrl: event.bannerS3Key
    ? APP_URL + bannerUrl("event-banner", event.id)
    : null,
  url: `${APP_URL}/events/${event.slug}`,
  mediaUrl: `${APP_URL}/api/v1/media?event=${event.slug}`,
  ...(isAdmin
    ? { requiresInvite: event.requiresInvite, seriesId: event.seriesId }
    : {}),
});

const toApiSeries = (folder: typeof series.$inferSelect) => ({
  id: folder.id,
  name: folder.name,
  slug: folder.slug,
  description: folder.description,
  visibility: folder.visibility,
  createdAt: folder.createdAt,
  bannerUrl: folder.bannerS3Key
    ? APP_URL + bannerUrl("series-banner", folder.id)
    : null,
  url: `${APP_URL}/series/${folder.slug}`,
});

const publicEvents = ({ isAdmin }: Key) =>
  isAdmin ? undefined : eq(events.visibility, "public");

export async function listApiEvents(
  key: Key,
  query: { search?: string; limit: number; offset: number },
) {
  const term = `%${escapeLike(query.search ?? "")}%`;
  const rows = await selectEvents(
    and(
      publicEvents(key),
      query.search
        ? or(
            ilike(events.name, term),
            ilike(events.description, term),
            ilike(events.location, term),
          )
        : undefined,
    ),
  )
    .limit(query.limit)
    .offset(query.offset);
  return rows.map((row) => toApiEvent(row, key));
}

export async function getApiEvent(key: Key, slug: string) {
  const [event] = await selectEvents(
    and(eq(events.slug, slug), publicEvents(key)),
  );
  ensure(event, "Event not found", 404);
  const [[people], folder] = await Promise.all([
    db
      .select({ count: countDistinct(eventParticipants.userId) })
      .from(eventParticipants)
      .where(eq(eventParticipants.eventId, event.id)),
    event.seriesId
      ? db.query.series.findFirst({ where: eq(series.id, event.seriesId) })
      : null,
  ]);
  return {
    ...toApiEvent(event, key),
    participantCount: people.count,
    series:
      folder && (key.isAdmin || folder.visibility === "public")
        ? { id: folder.id, name: folder.name, slug: folder.slug }
        : null,
  };
}

const publicSeries = ({ isAdmin }: Key) =>
  isAdmin ? undefined : eq(series.visibility, "public");

export async function listApiSeries(
  key: Key,
  query: { limit: number; offset: number },
) {
  const rows = await db.query.series.findMany({
    where: publicSeries(key),
    orderBy: [desc(series.createdAt)],
    limit: query.limit,
    offset: query.offset,
  });
  return rows.map(toApiSeries);
}

export async function getApiSeries(key: Key, slug: string) {
  const folder = await db.query.series.findFirst({
    where: and(eq(series.slug, slug), publicSeries(key)),
  });
  ensure(folder, "Series not found", 404);
  const albums = await selectEvents(
    and(eq(events.seriesId, folder.id), publicEvents(key)),
  );
  return {
    ...toApiSeries(folder),
    events: albums.map((event) => toApiEvent(event, key)),
  };
}
