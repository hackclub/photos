import "server-only";
import {
  and,
  count,
  eq,
  exists,
  gt,
  ilike,
  inArray,
  like,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import { latestPhotosByEvent } from "@/features/albums/queries";
import { toClientMedia } from "@/lib/client-media";
import {
  type LibraryFilters,
  type LibraryQuery,
  type LibraryScope,
  libraryQuery,
  libraryScope,
} from "@/lib/library-filters";
import type { MediaItem } from "@/lib/media-types";
import { publicUserColumns } from "@/lib/user-display";
import { isUuid } from "@/lib/uuid";
import {
  eventAccess,
  eventManagedBy,
  eventVisibleTo,
  visibleEventIds,
  withCanDelete,
} from "@/server/auth/permissions";
import type { Viewer } from "@/server/auth/viewer";
import { db } from "@/server/db";
import {
  eventParticipants,
  events,
  facePrivacyPreferences,
  media,
  mediaComments,
  mediaLikes,
  series,
  users,
} from "@/server/db/schema";
import {
  defineQuery,
  defineUserQuery,
  escapeLike,
  nothing,
} from "@/server/query";
import { taggedMediaIds } from "./tagged";

export type LibraryPage = { items: MediaItem[]; nextCursor: string | null };
const EMPTY: LibraryPage = { items: [], nextCursor: null };

/** Backed by `media_timeline_idx` and `media_event_timeline_idx`. */
const takenOrUploaded = sql`coalesce(${media.takenAt}, ${media.uploadedAt})`;
/** Photos someone asked to have blurred are hidden until that's decided. */
export const notUnderReview = sql`${media.blurStatus} is distinct from 'pending'`;

const contains = (text: string) => `%${escapeLike(text)}%`;
const never = sql`false`;

/** What the grid needs. EXIF and the rest of the metadata can be huge. */
const cardColumns = {
  id: true,
  eventId: true,
  uploadedById: true,
  filename: true,
  mimeType: true,
  width: true,
  height: true,
  duration: true,
  latitude: true,
  longitude: true,
  caption: true,
  takenAt: true,
  uploadedAt: true,
  thumbnailS3Key: true,
  blurStatus: true,
  globalAdminOnlyDelete: true,
} as const;

const cardExtras = {
  metadata:
    sql<unknown>`jsonb_build_object('color', ${media.metadata}->'color', 'blurDataURL', ${media.metadata}->'blurDataURL', 'placeholderTag', ${media.metadata}->'placeholderTag')`.as(
      "card_metadata",
    ),
  likeCount:
    sql<number>`(select count(*) from media_likes l where l.media_id = ${media.id})`
      .mapWith(Number)
      .as("like_count"),
};

const findCards = (
  options: Pick<
    NonNullable<Parameters<typeof db.query.media.findMany>[0]>,
    "where" | "orderBy" | "limit" | "offset"
  >,
) =>
  db.query.media.findMany({
    ...options,
    columns: cardColumns,
    extras: cardExtras,
    with: {
      event: { columns: { ...eventAccess, name: true, slug: true } },
      uploadedBy: { columns: publicUserColumns },
    },
  });

const toCards = (
  viewer: Viewer | null,
  rows: Awaited<ReturnType<typeof findCards>>,
) => withCanDelete(viewer, rows).map(toClientMedia);

const likedBy = (userId: string) =>
  inArray(
    media.id,
    db
      .select({ id: mediaLikes.mediaId })
      .from(mediaLikes)
      .where(eq(mediaLikes.userId, userId)),
  );

/** People by id or handle. */
const matchingUsers = (values: string[]) => {
  const ids = values.filter(isUuid);
  const handles = values
    .filter((value) => !isUuid(value))
    .map((value) => value.toLowerCase());
  return db
    .select({ id: users.id })
    .from(users)
    .where(
      or(
        ids.length ? inArray(users.id, ids) : undefined,
        handles.length
          ? inArray(sql`lower(${users.handle})`, handles)
          : undefined,
      ),
    );
};

/** Albums or folders by id, slug, or part of the name. */
const named = (table: typeof events | typeof series, values: string[]) =>
  or(
    ...values.map((value) =>
      isUuid(value)
        ? eq(table.id, value)
        : or(
            eq(table.slug, value.toLowerCase()),
            ilike(table.name, contains(value)),
          ),
    ),
  );

const has: Record<NonNullable<LibraryFilters["has"]>[number], SQL> = {
  // Broken GPS tags were saved as NaN, which Postgres sorts above any number.
  location: sql`abs(${media.latitude}) <= 90`,
  caption: gt(media.caption, ""),
  comments: exists(
    db
      .select({ one: sql`1` })
      .from(mediaComments)
      .where(eq(mediaComments.mediaId, media.id)),
  ),
  likes: exists(
    db
      .select({ one: sql`1` })
      .from(mediaLikes)
      .where(eq(mediaLikes.mediaId, media.id)),
  ),
};

const orientation = {
  portrait: sql`${media.height} > ${media.width} * 1.05`,
  landscape: sql`${media.width} > ${media.height} * 1.05`,
  square: sql`abs(${media.width} - ${media.height}) <= ${media.width} * 0.05`,
};

const camera = sql`concat_ws(' ', ${media.exifData}->>'Make', ${media.exifData}->>'make', ${media.exifData}->>'Model', ${media.exifData}->>'model')`;

/** Every word has to be somewhere: in the photo, its album, or its uploader. */
const matchesWord = (word: string) =>
  or(
    ilike(media.caption, contains(word)),
    ilike(media.filename, contains(word)),
    inArray(
      media.eventId,
      db
        .select({ id: events.id })
        .from(events)
        .where(ilike(events.name, contains(word))),
    ),
    inArray(
      media.uploadedById,
      db
        .select({ id: users.id })
        .from(users)
        .where(
          or(
            ilike(users.handle, contains(word)),
            ilike(users.preferredName, contains(word)),
          ),
        ),
    ),
  );

const dayAfter = (day: string) =>
  new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);

function filterBy(viewer: Viewer | null, filters: LibraryFilters) {
  const { type, uploaders, people, from, to } = filters;
  const inAlbums = (where: SQL | undefined) =>
    inArray(
      media.eventId,
      db.select({ id: events.id }).from(events).where(where),
    );
  return and(
    type && like(media.mimeType, type === "photo" ? "image/%" : "video/%"),
    uploaders?.length
      ? inArray(media.uploadedById, matchingUsers(uploaders))
      : undefined,
    people?.length
      ? inArray(media.id, taggedMediaIds(matchingUsers(people)))
      : undefined,
    filters.albums?.length
      ? inAlbums(named(events, filters.albums))
      : undefined,
    filters.folders?.length
      ? inAlbums(
          inArray(
            events.seriesId,
            db
              .select({ id: series.id })
              .from(series)
              .where(named(series, filters.folders)),
          ),
        )
      : undefined,
    from ? sql`${takenOrUploaded} >= ${from}::timestamp` : undefined,
    to ? sql`${takenOrUploaded} < ${dayAfter(to)}::timestamp` : undefined,
    filters.mine
      ? viewer
        ? eq(media.uploadedById, viewer.id)
        : never
      : undefined,
    filters.liked ? (viewer ? likedBy(viewer.id) : never) : undefined,
    ...(filters.has ?? []).map((flag) => has[flag]),
    filters.camera ? ilike(camera, contains(filters.camera)) : undefined,
    filters.orientation && orientation[filters.orientation],
    ...(filters.text ?? "")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 6)
      .map(matchesWord),
  );
}

/** People can hide their profile, or only what they're tagged in. */
async function mayOpen(viewer: Viewer | null, scope: LibraryScope) {
  if (!("userId" in scope)) return true;
  const [user, privacy] = await Promise.all([
    db.query.users.findFirst({
      where: eq(users.id, scope.userId),
      columns: { isBanned: true },
    }),
    db.query.facePrivacyPreferences.findFirst({
      where: eq(facePrivacyPreferences.userId, scope.userId),
      columns: { hideProfile: true, hideMentions: true },
    }),
  ]);
  if (!user || user.isBanned) return false;
  if (viewer?.id === scope.userId || viewer?.isGlobalAdmin) return true;
  return !(
    privacy?.hideProfile ||
    (scope.kind === "mentions" && privacy?.hideMentions)
  );
}

/** What a scope covers, minus everything this person may not see. */
function within(viewer: Viewer | null, scope: LibraryScope) {
  const visible = (where?: SQL) =>
    inArray(
      media.eventId,
      db
        .select({ id: events.id })
        .from(events)
        .where(and(eventVisibleTo(viewer), where)),
    );
  switch (scope.kind) {
    case "event":
      return and(
        eq(media.eventId, scope.eventId),
        visible(eq(events.id, scope.eventId)),
      );
    case "series":
      return visible(eq(events.seriesId, scope.seriesId));
    case "uploads":
      return and(visible(), eq(media.uploadedById, scope.userId));
    case "likes":
      return and(visible(), likedBy(scope.userId));
    case "mentions":
      return and(visible(), inArray(media.id, taggedMediaIds([scope.userId])));
    default:
      // Nothing to check for admins, and no subquery in the way of the index.
      return eventVisibleTo(viewer) ? visible() : undefined;
  }
}

/** `<time>_<id>` of the last photo, or `o:<offset>` when sorting by likes. */
function parseCursor(cursor?: string | null) {
  const offset = Number(/^o:(\d+)$/.exec(cursor ?? "")?.[1] ?? 0);
  const [, time, id] = /^(-?\d+)_(.+)$/.exec(cursor ?? "") ?? [];
  const after =
    time && isUuid(id)
      ? { at: new Date(Number(time)).toISOString(), id }
      : null;
  return { offset, after };
}

export async function getLibraryPage(
  viewer: Viewer | null,
  input: z.input<typeof libraryQuery>,
): Promise<LibraryPage> {
  const query: LibraryQuery = libraryQuery.parse(input);
  const { scope, filters = {}, sort, limit } = query;
  if (viewer?.isBanned || !(await mayOpen(viewer, scope))) return EMPTY;

  const { offset, after } = parseCursor(query.cursor);
  const byLikes = sort === "likes";
  const ascending = query.order === "asc" && !byLikes;
  const key = sort === "uploaded" ? sql`${media.uploadedAt}` : takenOrUploaded;
  const direction = ascending ? sql`asc` : sql`desc`;

  const rows = await findCards({
    where: and(
      notUnderReview,
      within(viewer, scope),
      filterBy(viewer, filters),
      after && !byLikes
        ? sql`(${key}, ${media.id}) ${ascending ? sql`>` : sql`<`} (${after.at}::timestamp, ${after.id}::uuid)`
        : undefined,
    ),
    orderBy: byLikes
      ? sql`(select count(*) from media_likes l where l.media_id = ${media.id}) desc, ${key} desc, ${media.id} desc`
      : sql`${key} ${direction}, ${media.id} ${direction}`,
    limit: limit + 1,
    offset: byLikes ? offset : undefined,
  });
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  const lastAt =
    sort === "uploaded"
      ? last?.uploadedAt
      : (last?.takenAt ?? last?.uploadedAt);
  return {
    items: toCards(viewer, page),
    nextCursor:
      rows.length <= limit || !last || !lastAt
        ? null
        : byLikes
          ? `o:${offset + limit}`
          : `${lastAt.getTime()}_${last.id}`,
  };
}

/** These photos, in this order, minus any this person may not see. */
export async function getLibraryItems(viewer: Viewer | null, ids: string[]) {
  if (ids.length === 0) return [];
  const rows = await findCards({
    where: and(
      inArray(media.id, ids),
      notUnderReview,
      inArray(media.eventId, visibleEventIds(viewer)),
    ),
  });
  const byId = new Map(toCards(viewer, rows).map((item) => [item.id, item]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

/** The newest uploads, and everything that decides what someone may see. */
async function getLibraryUpdates(
  viewer: Viewer | null,
  query: Pick<LibraryQuery, "scope" | "filters" | "order">,
) {
  const allowed = await db
    .select({ id: events.id, visibility: events.visibility })
    .from(events)
    .where(eventVisibleTo(viewer))
    .orderBy(events.id);
  const page = await getLibraryPage(viewer, { ...query, sort: "uploaded" });
  return {
    ...page,
    visibleEventIds: allowed.map((event) => event.id),
    /** When this changes, what was loaded before may no longer be allowed. */
    accessKey: JSON.stringify([
      viewer?.id,
      viewer?.isGlobalAdmin,
      [...(viewer?.adminEventIds ?? [])].sort(),
      [...(viewer?.adminSeriesIds ?? [])].sort(),
      allowed,
    ]),
  };
}
export type LibraryUpdates = Awaited<ReturnType<typeof getLibraryUpdates>>;

export const libraryQueries = {
  library: defineQuery(libraryQuery, getLibraryPage),

  libraryUpdates: defineQuery(
    libraryQuery.pick({ scope: true, filters: true, order: true }),
    getLibraryUpdates,
  ),

  photos: defineQuery(z.array(z.guid()).max(60), getLibraryItems),

  /** How many photos each month has, newest first. */
  timeline: defineQuery(
    z.object({ scope: libraryScope, by: z.enum(["taken", "uploaded"]) }),
    async (viewer, { scope, by }) => {
      if (viewer?.isBanned || !(await mayOpen(viewer, scope))) return [];
      const date =
        by === "uploaded" ? sql`${media.uploadedAt}` : takenOrUploaded;
      return db
        .select({
          month: sql<string>`to_char(${date}, 'YYYY-MM')`,
          count: count(),
        })
        .from(media)
        .where(and(notUnderReview, within(viewer, scope)))
        .groupBy(sql`1`)
        .orderBy(sql`1 desc`);
    },
  ),

  /** Albums this person can add photos to. */
  uploadTargets: defineUserQuery(nothing, async (viewer) => {
    const rows = await db
      .select({
        id: events.id,
        name: events.name,
        slug: events.slug,
        eventDate: events.eventDate,
      })
      .from(events)
      .where(
        viewer.isGlobalAdmin
          ? undefined
          : or(
              eventManagedBy(viewer),
              inArray(
                events.id,
                db
                  .select({ id: eventParticipants.eventId })
                  .from(eventParticipants)
                  .where(eq(eventParticipants.userId, viewer.id)),
              ),
            ),
      )
      .orderBy(sql`${events.eventDate} desc nulls last`);
    const latest = await latestPhotosByEvent(
      rows.map((event) => event.id),
      1,
    );
    return rows.map((event) => ({
      ...event,
      eventDate: event.eventDate?.toISOString() ?? null,
      cover: latest.get(event.id)?.[0]?.src ?? null,
    }));
  }),
};
