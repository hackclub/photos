"use server";

import {
  and,
  count,
  eq,
  exists,
  ilike,
  inArray,
  isNotNull,
  isNull,
  like,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { latestPhotosByEvent } from "@/features/albums/queries";
import type { LibraryFilters, SortKey } from "@/features/search/filters";
import { toClientMedia } from "@/lib/client-media";
import type { MediaItem } from "@/lib/media-types";
import {
  augmentMediaWithPermissions,
  can,
  getAccessibleEventIds,
  getUserContext,
} from "@/server/auth/policy";
import { getSession } from "@/server/auth/session";
import { db } from "@/server/db";
import { leanMediaColumns } from "@/server/db/lean-columns";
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
import { taggedMediaIds } from "./tagged";

export type LibraryScope =
  | { kind: "all" }
  | { kind: "event"; eventId: string }
  | { kind: "series"; seriesId: string }
  | { kind: "uploads"; userId: string }
  | { kind: "likes"; userId: string }
  | { kind: "mentions"; userId: string };

export type LibraryQuery = {
  scope: LibraryScope;
  cursor?: string | null;
  limit?: number;
  /** Legacy shorthand for filters.type. */
  type?: "all" | "photo" | "video";
  order?: "desc" | "asc";
  filters?: LibraryFilters;
  sort?: SortKey;
};

export type LibraryPage = {
  items: MediaItem[];
  nextCursor: string | null;
};

const EMPTY: LibraryPage = { items: [], nextCursor: null };
const sortKey = sql`coalesce(${media.takenAt}, ${media.uploadedAt})`;

function parseOffset(cursor?: string | null) {
  if (!cursor?.startsWith("o:")) return 0;
  const n = Number(cursor.slice(2));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function parseCursor(cursor?: string | null) {
  if (!cursor || cursor.startsWith("o:")) return null;
  const at = cursor.indexOf("_");
  if (at < 1) return null;
  const ms = Number(cursor.slice(0, at));
  const id = cursor.slice(at + 1);
  if (!Number.isFinite(ms) || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  return { date: new Date(ms), id };
}

async function canViewUserScope(
  ctx: Awaited<ReturnType<typeof getUserContext>>,
  userId: string,
  kind: "uploads" | "likes" | "mentions",
) {
  const [target, privacy] = await Promise.all([
    db.query.users.findFirst({
      where: eq(users.id, userId),
      columns: { id: true, isBanned: true },
    }),
    db.query.facePrivacyPreferences.findFirst({
      where: eq(facePrivacyPreferences.userId, userId),
      columns: { hideProfile: true, hideMentions: true },
    }),
  ]);
  if (!target || target.isBanned) return false;
  if (ctx?.id === userId || ctx?.isGlobalAdmin) return true;
  if (privacy?.hideProfile) return false;
  if (kind === "mentions" && privacy?.hideMentions) return false;
  return true;
}

export async function getLibraryPage(
  query: LibraryQuery,
): Promise<LibraryPage> {
  const session = await getSession();
  const ctx = await getUserContext(session?.id);
  if (ctx?.isBanned) return EMPTY;

  const { scope } = query;
  if (
    (scope.kind === "uploads" ||
      scope.kind === "likes" ||
      scope.kind === "mentions") &&
    !(await canViewUserScope(ctx, scope.userId, scope.kind))
  ) {
    return EMPTY;
  }
  // Opening one album should not scan every album's visibility every page.
  const allEvents =
    scope.kind === "event"
      ? await db.query.events
          .findFirst({
            where: eq(events.id, scope.eventId),
            columns: {
              id: true,
              visibility: true,
              seriesId: true,
              name: true,
              slug: true,
            },
          })
          .then((event) => (event ? [event] : []))
      : await db.query.events.findMany({
          columns: {
            id: true,
            visibility: true,
            seriesId: true,
            name: true,
            slug: true,
          },
        });
  if (allEvents.length === 0) return EMPTY;

  let eventIds: string[];
  if (scope.kind === "event") {
    if (!(await can(ctx, "view", "event", allEvents[0]))) return EMPTY;
    eventIds = [allEvents[0].id];
  } else {
    const accessible = await getAccessibleEventIds(ctx?.id, allEvents);
    eventIds = allEvents.filter((e) => accessible.has(e.id)).map((e) => e.id);
    if (scope.kind === "series") {
      const inSeries = new Set(
        allEvents.filter((e) => e.seriesId === scope.seriesId).map((e) => e.id),
      );
      eventIds = eventIds.filter((id) => inSeries.has(id));
    }
    if (eventIds.length === 0) return EMPTY;
  }

  const filters: LibraryFilters = { ...(query.filters ?? {}) };
  if (!filters.type && query.type && query.type !== "all") {
    filters.type = query.type;
  }
  const sort: SortKey = query.sort ?? "taken";
  const limit = Math.max(1, Math.min(300, query.limit ?? 160));
  const order = sort !== "likes" && query.order === "asc" ? "asc" : "desc";
  const cursor = parseCursor(query.cursor);
  const offset = sort === "likes" ? parseOffset(query.cursor) : 0;
  const sortExpr = sort === "uploaded" ? sql`${media.uploadedAt}` : sortKey;

  // ---- resolve human filters (handles, album names...) to ids ----------
  const lookup = async (values: string[] | undefined) => {
    if (!values?.length) return null;
    const ids = values.filter((v) => /^[0-9a-f-]{36}$/i.test(v));
    const handles = values
      .filter((v) => !/^[0-9a-f-]{36}$/i.test(v))
      .map((v) => v.toLowerCase());
    const rows = await db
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
    return rows.map((row) => row.id);
  };
  const [uploaderIds, peopleIds] = await Promise.all([
    lookup(filters.uploaders),
    lookup(filters.people),
  ]);
  if (
    (filters.uploaders?.length && !uploaderIds?.length) ||
    (filters.people?.length && !peopleIds?.length)
  ) {
    return EMPTY;
  }

  const matchesText = (event: (typeof allEvents)[number], needle: string) =>
    event.id === needle ||
    event.slug.toLowerCase() === needle.toLowerCase() ||
    event.name.toLowerCase().includes(needle.toLowerCase());
  if (filters.albums?.length) {
    const wanted = filters.albums;
    eventIds = eventIds.filter((id) => {
      const event = allEvents.find((candidate) => candidate.id === id);
      return event
        ? wanted.some((needle) => matchesText(event, needle))
        : false;
    });
  }
  if (filters.folders?.length) {
    const folders = await db.query.series.findMany({
      columns: { id: true, slug: true, name: true },
    });
    const folderIds = new Set(
      folders
        .filter((folder) =>
          filters.folders?.some(
            (needle) =>
              folder.id === needle ||
              folder.slug.toLowerCase() === needle.toLowerCase() ||
              folder.name.toLowerCase().includes(needle.toLowerCase()),
          ),
        )
        .map((folder) => folder.id),
    );
    const inFolder = new Set(
      allEvents
        .filter((event) => event.seriesId && folderIds.has(event.seriesId))
        .map((event) => event.id),
    );
    eventIds = eventIds.filter((id) => inFolder.has(id));
  }
  if (eventIds.length === 0) return EMPTY;

  const conditions = [
    inArray(media.eventId, eventIds),
    or(isNull(media.blurStatus), ne(media.blurStatus, "pending")),
  ];
  if (filters.type === "photo")
    conditions.push(like(media.mimeType, "image/%"));
  if (filters.type === "video")
    conditions.push(like(media.mimeType, "video/%"));
  if (uploaderIds?.length)
    conditions.push(inArray(media.uploadedById, uploaderIds));
  if (peopleIds?.length) {
    conditions.push(inArray(media.id, taggedMediaIds(peopleIds)));
  }
  if (filters.from) {
    conditions.push(
      sql`${sortKey} >= ${`${filters.from}T00:00:00Z`}::timestamp`,
    );
  }
  if (filters.to) {
    const end = new Date(`${filters.to}T00:00:00Z`);
    end.setUTCDate(end.getUTCDate() + 1);
    conditions.push(sql`${sortKey} < ${end.toISOString()}::timestamp`);
  }
  if (filters.mine) {
    conditions.push(session ? eq(media.uploadedById, session.id) : sql`false`);
  }
  if (filters.liked) {
    conditions.push(
      session
        ? inArray(
            media.id,
            db
              .select({ id: mediaLikes.mediaId })
              .from(mediaLikes)
              .where(eq(mediaLikes.userId, session.id)),
          )
        : sql`false`,
    );
  }
  for (const flag of filters.has ?? []) {
    // Broken GPS tags were saved as NaN, which Postgres sorts above any number.
    if (flag === "location") conditions.push(sql`abs(${media.latitude}) <= 90`);
    if (flag === "caption") {
      conditions.push(isNotNull(media.caption), ne(media.caption, ""));
    }
    if (flag === "comments") {
      conditions.push(
        exists(
          db
            .select({ one: sql`1` })
            .from(mediaComments)
            .where(eq(mediaComments.mediaId, media.id)),
        ),
      );
    }
    if (flag === "likes") {
      conditions.push(
        exists(
          db
            .select({ one: sql`1` })
            .from(mediaLikes)
            .where(eq(mediaLikes.mediaId, media.id)),
        ),
      );
    }
  }
  if (filters.camera?.trim()) {
    const camPattern = `%${filters.camera.trim().replace(/[%_]/g, "\\$&")}%`;
    conditions.push(
      sql`(coalesce(${media.exifData}->>'Make', '') || ' ' || coalesce(${media.exifData}->>'make', '') || ' ' || coalesce(${media.exifData}->>'Model', '') || ' ' || coalesce(${media.exifData}->>'model', '')) ilike ${camPattern}`,
    );
  }
  if (filters.orientation === "portrait") {
    conditions.push(sql`${media.height} > ${media.width} * 1.05`);
  } else if (filters.orientation === "landscape") {
    conditions.push(sql`${media.width} > ${media.height} * 1.05`);
  } else if (filters.orientation === "square") {
    conditions.push(
      sql`${media.width} is not null and abs(${media.width} - ${media.height}) <= ${media.width} * 0.05`,
    );
  }
  for (const word of (filters.text ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 6)) {
    const pattern = `%${word.replace(/[%_]/g, "\\$&")}%`;
    conditions.push(
      or(
        ilike(media.caption, pattern),
        ilike(media.filename, pattern),
        inArray(
          media.eventId,
          db
            .select({ id: events.id })
            .from(events)
            .where(ilike(events.name, pattern)),
        ),
        inArray(
          media.uploadedById,
          db
            .select({ id: users.id })
            .from(users)
            .where(
              or(
                ilike(users.handle, pattern),
                ilike(users.preferredName, pattern),
              ),
            ),
        ),
      ) as ReturnType<typeof or> & object,
    );
  }
  if (scope.kind === "uploads") {
    conditions.push(eq(media.uploadedById, scope.userId));
  } else if (scope.kind === "likes") {
    conditions.push(
      inArray(
        media.id,
        db
          .select({ id: mediaLikes.mediaId })
          .from(mediaLikes)
          .where(eq(mediaLikes.userId, scope.userId)),
      ),
    );
  } else if (scope.kind === "mentions") {
    conditions.push(inArray(media.id, taggedMediaIds([scope.userId])));
  }
  if (cursor) {
    conditions.push(
      order === "desc"
        ? sql`(${sortExpr}, ${media.id}) < (${cursor.date.toISOString()}::timestamp, ${cursor.id}::uuid)`
        : sql`(${sortExpr}, ${media.id}) > (${cursor.date.toISOString()}::timestamp, ${cursor.id}::uuid)`,
    );
  }

  const rows = await db.query.media.findMany({
    where: and(...conditions),
    columns: leanMediaColumns,
    with: {
      event: {
        columns: {
          id: true,
          name: true,
          slug: true,
          visibility: true,
          seriesId: true,
        },
      },
      uploadedBy: {
        columns: {
          id: true,
          preferredName: true,
          handle: true,
          slackId: true,
          isGlobalAdmin: true,
        },
      },
    },
    extras: {
      color: sql<string | null>`${media.metadata}->>'color'`.as("color"),
      blurDataURL: sql<string | null>`${media.metadata}->>'blurDataURL'`.as(
        "blur_data_url",
      ),
      placeholderTag: sql<
        string | null
      >`${media.metadata}->>'placeholderTag'`.as("placeholder_tag"),
    },
    orderBy:
      sort === "likes"
        ? sql`(select count(*) from media_likes ml where ml.media_id = ${media.id}) desc, ${sortKey} desc, ${media.id} desc`
        : order === "asc"
          ? sql`${sortExpr} asc, ${media.id} asc`
          : sql`${sortExpr} desc, ${media.id} desc`,
    limit: limit + 1,
    offset: offset || undefined,
  });

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  if (page.length === 0) return EMPTY;

  const likeRows = await db
    .select({
      mediaId: mediaLikes.mediaId,
      count: sql<number>`count(*)::int`,
    })
    .from(mediaLikes)
    .where(
      inArray(
        mediaLikes.mediaId,
        page.map((row) => row.id),
      ),
    )
    .groupBy(mediaLikes.mediaId);
  const likeCounts = new Map(likeRows.map((row) => [row.mediaId, row.count]));

  const withPermissions = await augmentMediaWithPermissions(session?.id, page);
  const items = withPermissions.map((row) =>
    toClientMedia({ ...row, likeCount: likeCounts.get(row.id) ?? 0 }),
  );

  const last = page[page.length - 1];
  const lastDate =
    sort === "uploaded" ? last.uploadedAt : (last.takenAt ?? last.uploadedAt);
  return {
    items,
    nextCursor: hasMore
      ? sort === "likes"
        ? `o:${offset + limit}`
        : `${new Date(lastDate).getTime()}_${last.id}`
      : null,
  };
}

export type UploadTarget = {
  id: string;
  name: string;
  slug: string;
  eventDate: string | null;
  /** Its newest photo. */
  cover: string | null;
};

export type LibraryLivePage = LibraryPage & {
  viewerId: string | null;
  accessibleEventIds: string[];
  /** Changes to identity, visibility or management permissions invalidate history. */
  permissionKey: string;
};

/**
 * Bounded, uncached reconciliation for Date uploaded libraries.
 * Reuse the normal query so live results have exactly the same filtering and ACLs.
 * Never accept a client cursor/limit for this first-window check.
 */
export async function getLibraryLivePage(
  query: Pick<LibraryQuery, "scope" | "filters" | "type" | "order">,
): Promise<LibraryLivePage> {
  const session = await getSession();
  const ctx = await getUserContext(session?.id);
  const allEvents = ctx?.isBanned
    ? []
    : await db.query.events.findMany({
        columns: { id: true, visibility: true, seriesId: true },
      });
  const accessible = await getAccessibleEventIds(ctx?.id, allEvents);
  const allowedEvents = allEvents
    .filter((event) => accessible.has(event.id))
    .sort((a, b) => a.id.localeCompare(b.id));
  const permissionKey = JSON.stringify([
    session?.id ?? null,
    ctx?.isBanned ?? false,
    ctx?.isGlobalAdmin ?? false,
    ctx?.eventAdmins.map((admin) => admin.eventId).sort() ?? [],
    ctx?.seriesAdmins.map((admin) => admin.seriesId).sort() ?? [],
    allowedEvents,
  ]);
  const page = ctx?.isBanned
    ? EMPTY
    : await getLibraryPage({
        scope: query.scope,
        filters: query.filters,
        type: query.type,
        order: query.order === "asc" ? "asc" : "desc",
        sort: "uploaded",
        limit: 160,
        cursor: null,
      });
  return {
    ...page,
    viewerId: session?.id ?? null,
    accessibleEventIds: allowedEvents.map((event) => event.id),
    permissionKey,
  };
}

/** Albums the current user can add photos to. */
export async function getUploadTargets(): Promise<UploadTarget[]> {
  const session = await getSession();
  if (!session) return [];
  const ctx = await getUserContext(session.id);
  if (!ctx || ctx.isBanned) return [];

  const rows = ctx.isGlobalAdmin
    ? await db.query.events.findMany({
        columns: { id: true, name: true, slug: true, eventDate: true },
        orderBy: sql`${events.eventDate} desc nulls last`,
      })
    : (
        await db.query.eventParticipants.findMany({
          where: eq(eventParticipants.userId, session.id),
          with: {
            event: {
              columns: { id: true, name: true, slug: true, eventDate: true },
            },
          },
        })
      )
        .map((row) => row.event)
        .sort(
          (a, b) =>
            (b.eventDate?.getTime() ?? 0) - (a.eventDate?.getTime() ?? 0),
        );

  const latest = await latestPhotosByEvent(
    rows.map((event) => event.id),
    1,
  );
  return rows.map((event) => ({
    id: event.id,
    name: event.name,
    slug: event.slug,
    eventDate: event.eventDate ? event.eventDate.toISOString() : null,
    cover: latest.get(event.id)?.[0]?.src ?? null,
  }));
}

/** A single photo, for deep links to photos outside the loaded page. */
export type TimelineMonth = {
  /** YYYY-MM */
  month: string;
  count: number;
};

/** How many photos each month holds, newest first, for "jump to date". */
export async function getTimeline(
  scope: LibraryScope,
  source: "taken" | "uploaded" = "taken",
): Promise<TimelineMonth[]> {
  const session = await getSession();
  const ctx = await getUserContext(session?.id);
  if (ctx?.isBanned) return [];
  if (
    (scope.kind === "uploads" ||
      scope.kind === "likes" ||
      scope.kind === "mentions") &&
    !(await canViewUserScope(ctx, scope.userId, scope.kind))
  ) {
    return [];
  }
  const all = await db.query.events.findMany({
    columns: { id: true, visibility: true, seriesId: true },
    where:
      scope.kind === "event"
        ? eq(events.id, scope.eventId)
        : scope.kind === "series"
          ? eq(events.seriesId, scope.seriesId)
          : undefined,
  });
  const eventIds =
    scope.kind === "event"
      ? all[0] && (await can(ctx, "view", "event", all[0]))
        ? [all[0].id]
        : []
      : [...(await getAccessibleEventIds(ctx?.id, all))];
  if (eventIds.length === 0) return [];

  const date = source === "uploaded" ? sql`${media.uploadedAt}` : sortKey;
  const month = sql<string>`to_char(${date}, 'YYYY-MM')`;
  const conditions = [
    inArray(media.eventId, eventIds),
    or(isNull(media.blurStatus), ne(media.blurStatus, "pending")),
  ];
  if (scope.kind === "uploads") {
    conditions.push(eq(media.uploadedById, scope.userId));
  } else if (scope.kind === "likes") {
    conditions.push(
      inArray(
        media.id,
        db
          .select({ id: mediaLikes.mediaId })
          .from(mediaLikes)
          .where(eq(mediaLikes.userId, scope.userId)),
      ),
    );
  } else if (scope.kind === "mentions") {
    conditions.push(inArray(media.id, taggedMediaIds([scope.userId])));
  }
  return db
    .select({ month, count: sql<number>`count(*)::int` })
    .from(media)
    .where(and(...conditions))
    .groupBy(sql`1`)
    .orderBy(sql`1 desc`);
}

export async function getLibraryItem(id: string): Promise<MediaItem | null> {
  return (await getLibraryItems([id]))[0] ?? null;
}

/** These photos, in this order, minus any you're not allowed to see. */
export async function getLibraryItems(ids: string[]): Promise<MediaItem[]> {
  const wanted = ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 60);
  if (wanted.length === 0) return [];
  const session = await getSession();
  const ctx = await getUserContext(session?.id);
  if (ctx?.isBanned) return [];
  const rows = await db.query.media.findMany({
    where: inArray(media.id, wanted),
    columns: leanMediaColumns,
    extras: {
      blurDataURL: sql<string | null>`${media.metadata}->>'blurDataURL'`.as(
        "blur_data_url",
      ),
      placeholderTag: sql<
        string | null
      >`${media.metadata}->>'placeholderTag'`.as("placeholder_tag"),
    },
    with: {
      event: {
        columns: {
          id: true,
          name: true,
          slug: true,
          visibility: true,
          seriesId: true,
        },
      },
      uploadedBy: {
        columns: {
          id: true,
          preferredName: true,
          handle: true,
          slackId: true,
          isGlobalAdmin: true,
        },
      },
    },
  });
  const found = rows.filter((row) => row.event && row.blurStatus !== "pending");
  const accessible = await getAccessibleEventIds(ctx?.id, [
    ...new Map(found.map((row) => [row.event.id, row.event])).values(),
  ]);
  const visible = found.filter((row) => accessible.has(row.event.id));
  if (visible.length === 0) return [];
  const [withPermissions, likes] = await Promise.all([
    augmentMediaWithPermissions(session?.id, visible),
    db
      .select({ id: mediaLikes.mediaId, n: count() })
      .from(mediaLikes)
      .where(
        inArray(
          mediaLikes.mediaId,
          visible.map((row) => row.id),
        ),
      )
      .groupBy(mediaLikes.mediaId),
  ]);
  const likeCounts = new Map(likes.map((row) => [row.id, row.n]));
  const byId = new Map(
    withPermissions.map((row) => [
      row.id,
      toClientMedia({ ...row, likeCount: likeCounts.get(row.id) ?? 0 }),
    ]),
  );
  return wanted.flatMap((id) => byId.get(id) ?? []);
}

export type Suggestion = {
  /** What gets inserted after `key:`; includes the @ for people. */
  value: string;
  label: string;
  hint?: string;
  user?: { name: string; slackId: string | null; handle: string | null };
};

/** Autocomplete for `from:` / `with:` (people), `in:` (albums), `folder:`. */
export async function suggestSearch(
  kind: "person" | "album" | "folder",
  query: string,
): Promise<Suggestion[]> {
  const session = await getSession();
  const ctx = await getUserContext(session?.id);
  if (ctx?.isBanned) return [];
  const q = query.trim().replace(/^[@#]/, "").replace(/[%_]/g, "\\$&");
  const pattern = `${q}%`;
  const loose = `%${q}%`;

  if (kind === "person") {
    if (!ctx) return [];
    const rows = await db
      .select({
        id: users.id,
        handle: users.handle,
        name: users.preferredName,
        slackId: users.slackId,
      })
      .from(users)
      .where(
        and(
          isNull(users.deletedAt),
          sql`${users.migrationMode} is null`,
          isNotNull(users.handle),
          q
            ? or(
                ilike(users.handle, pattern),
                ilike(users.preferredName, pattern),
              )
            : undefined,
        ),
      )
      .orderBy(users.handle)
      .limit(8);
    return rows.map((row) => ({
      value: `@${row.handle}`,
      label: row.name || row.handle || "Unknown",
      hint: row.handle ? `@${row.handle}` : undefined,
      user: {
        name: row.name || row.handle || "Unknown",
        slackId: row.slackId,
        handle: row.handle,
      },
    }));
  }

  if (kind === "album") {
    const all = await db.query.events.findMany({
      columns: {
        id: true,
        visibility: true,
        seriesId: true,
        name: true,
        slug: true,
        eventDate: true,
      },
      where: q
        ? or(ilike(events.name, loose), ilike(events.slug, loose))
        : undefined,
      orderBy: sql`${events.eventDate} desc nulls last`,
      limit: 40,
    });
    const accessible = await getAccessibleEventIds(ctx?.id, all);
    return all
      .filter((event) => accessible.has(event.id))
      .slice(0, 8)
      .map((event) => ({
        value: event.slug,
        label: event.name,
        hint: event.eventDate
          ? new Intl.DateTimeFormat("en-US", {
              month: "short",
              year: "numeric",
              timeZone: "UTC",
            }).format(event.eventDate)
          : undefined,
      }));
  }

  const candidates = await db.query.series.findMany({
    columns: { id: true, name: true, slug: true, visibility: true },
    where: q
      ? or(ilike(series.name, loose), ilike(series.slug, loose))
      : undefined,
    limit: 40,
  });
  const visible = await Promise.all(
    candidates.map(async (folder) =>
      (await can(ctx, "view", "series", folder)) ? folder : null,
    ),
  );
  const folders = visible
    .filter((folder): folder is NonNullable<typeof folder> => folder !== null)
    .slice(0, 8);
  return folders.map((folder) => ({
    value: folder.slug,
    label: folder.name,
    hint: "Folder",
  }));
}
