import "server-only";
import {
  and,
  asc,
  count,
  countDistinct,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  ne,
  or,
  sql,
  sum,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { latestPhotosByEvent } from "@/features/albums/queries";
import { getLibraryItems } from "@/features/gallery/queries";
import { bannerUrl } from "@/lib/media-urls";
import {
  getUserDisplayName,
  publicUserColumns,
  toPublicUser,
} from "@/lib/user-display";
import { PENDING_OWNER_ID } from "@/server/auth/pending";
import { eventManagedBy } from "@/server/auth/permissions";
import type { Viewer } from "@/server/auth/viewer";
import { db } from "@/server/db";
import {
  apiKeys,
  auditLogs,
  blurRequests,
  dataExports,
  eventAdmins,
  eventParticipants,
  events,
  media,
  mediaComments,
  mediaLikes,
  mediaMentions,
  pendingEventAdmins,
  pendingSeriesAdmins,
  reports,
  series,
  seriesAdmins,
  users,
} from "@/server/db/schema";
import { ensure } from "@/server/errors";
import { signDownload } from "@/server/media/storage";
import {
  defineAdminQuery,
  escapeLike,
  nothing,
  searchText,
} from "@/server/query";
import { scanStorage } from "./storage";

const bytes = sql<number>`coalesce(sum(${media.fileSize}), 0)`.mapWith(Number);

// ------------------------------------------------- albums and folders ----

export async function getManagedAlbums(viewer: Viewer) {
  const rows = await db
    .select({
      id: events.id,
      name: events.name,
      slug: events.slug,
      visibility: events.visibility,
      eventDate: events.eventDate,
      location: events.location,
      bannerS3Key: events.bannerS3Key,
      photoCount: count(media.id),
      size: bytes,
    })
    .from(events)
    .leftJoin(media, eq(media.eventId, events.id))
    .where(eventManagedBy(viewer))
    .groupBy(events.id)
    .orderBy(desc(events.createdAt));
  const covers = await latestPhotosByEvent(
    rows.filter((row) => !row.bannerS3Key).map((row) => row.id),
    1,
  );
  return rows.map(({ bannerS3Key, eventDate, ...row }) => ({
    ...row,
    eventDate: eventDate?.toISOString() ?? null,
    cover: bannerS3Key
      ? bannerUrl("event-banner", row.id, true)
      : (covers.get(row.id)?.[0]?.src ?? null),
  }));
}
export type ManagedAlbum = Awaited<ReturnType<typeof getManagedAlbums>>[number];

const managedFolders = (viewer: Viewer) =>
  viewer.isGlobalAdmin
    ? undefined
    : viewer.adminSeriesIds.size
      ? inArray(series.id, [...viewer.adminSeriesIds])
      : sql`false`;

/** To put an album into. */
export const getFolderChoices = (viewer: Viewer) =>
  db
    .select({ id: series.id, name: series.name })
    .from(series)
    .where(managedFolders(viewer))
    .orderBy(asc(series.name));

export async function getManagedFolders(viewer: Viewer) {
  const rows = await db
    .select({
      id: series.id,
      name: series.name,
      slug: series.slug,
      visibility: series.visibility,
      bannerS3Key: series.bannerS3Key,
      albumCount: countDistinct(events.id),
      newestAlbum: sql<
        string | null
      >`(array_agg(${events.id} order by ${media.uploadedAt} desc nulls last))[1]`,
      photoCount: count(media.id),
      size: bytes,
    })
    .from(series)
    .leftJoin(events, eq(events.seriesId, series.id))
    .leftJoin(media, eq(media.eventId, events.id))
    .where(managedFolders(viewer))
    .groupBy(series.id)
    .orderBy(desc(series.createdAt));
  const covers = await latestPhotosByEvent(
    rows.flatMap((row) => (row.bannerS3Key ? [] : (row.newestAlbum ?? []))),
    1,
  );
  return rows.map(({ bannerS3Key, newestAlbum, ...row }) => ({
    ...row,
    cover: bannerS3Key
      ? bannerUrl("series-banner", row.id)
      : (covers.get(newestAlbum ?? "")?.[0]?.src ?? null),
  }));
}
export type ManagedFolder = Awaited<
  ReturnType<typeof getManagedFolders>
>[number];

/** Who runs an album or folder. Slack IDs are for people without an account. */
export async function getAdminsOf(
  viewer: Viewer,
  kind: "event" | "series",
  id: string,
) {
  const user = { columns: publicUserColumns } as const;
  const [admins, pending] = await Promise.all([
    kind === "event"
      ? db.query.eventAdmins.findMany({
          where: eq(eventAdmins.eventId, id),
          with: { user },
        })
      : db.query.seriesAdmins.findMany({
          where: eq(seriesAdmins.seriesId, id),
          with: { user },
        }),
    !viewer.isGlobalAdmin
      ? []
      : kind === "event"
        ? db.query.pendingEventAdmins.findMany({
            where: and(
              eq(pendingEventAdmins.eventId, id),
              isNull(pendingEventAdmins.claimedAt),
            ),
          })
        : db.query.pendingSeriesAdmins.findMany({
            where: and(
              eq(pendingSeriesAdmins.seriesId, id),
              isNull(pendingSeriesAdmins.claimedAt),
            ),
          }),
  ]);
  return {
    admins: admins.map((row) => toPublicUser(row.user)),
    pendingSlackIds: [...new Set(pending.map((row) => row.slackId))],
  };
}
export type AdminsOf = Awaited<ReturnType<typeof getAdminsOf>>;

// ------------------------------------------------------------ overview ----

export async function getOverview(viewer: Viewer) {
  const [[files], userCount, albumCount, folderCount, reportCount, recent] =
    await Promise.all([
      db.select({ count: count(), size: bytes }).from(media),
      db.$count(users),
      db.$count(events),
      db.$count(series),
      db.$count(reports, eq(reports.status, "pending")),
      db
        .select({ id: media.id })
        .from(media)
        .orderBy(desc(media.uploadedAt))
        .limit(12),
    ]);
  return {
    files,
    userCount,
    albumCount,
    folderCount,
    reportCount,
    recent: await getLibraryItems(
      viewer,
      recent.map((row) => row.id),
    ),
  };
}

// --------------------------------------------------------------- users ----

export async function getUsers() {
  const banner = alias(users, "banner");
  const target = alias(users, "target");
  const usage = db
    .select({
      userId: media.uploadedById,
      photoCount: count().as("photo_count"),
      size: sum(media.fileSize).mapWith(Number).as("size"),
    })
    .from(media)
    .groupBy(media.uploadedById)
    .as("usage");
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      preferredName: users.preferredName,
      handle: users.handle,
      email: users.email,
      slackId: users.slackId,
      hackclubId: users.hackclubId,
      verificationStatus: users.verificationStatus,
      bio: users.bio,
      socialLinks: users.socialLinks,
      isGlobalAdmin: users.isGlobalAdmin,
      storageLimit: users.storageLimit,
      isBanned: users.isBanned,
      banReason: users.banReason,
      bannedAt: users.bannedAt,
      bannedBy: banner.handle,
      migrationMode: users.migrationMode,
      migratedTo: target.handle,
      createdAt: users.createdAt,
      photoCount: usage.photoCount,
      size: usage.size,
    })
    .from(users)
    .leftJoin(usage, eq(usage.userId, users.id))
    .leftJoin(banner, eq(banner.id, users.bannedById))
    .leftJoin(target, eq(target.id, users.migratedToUserId))
    .where(isNull(users.deletedAt))
    .orderBy(desc(users.createdAt));
  return rows.map((row) => ({
    ...row,
    displayName: getUserDisplayName(row),
    photoCount: row.photoCount ?? 0,
    size: row.size ?? 0,
  }));
}
export type AdminUser = Awaited<ReturnType<typeof getUsers>>[number];

const accountColumns = {
  ...publicUserColumns,
  name: true,
  email: true,
  hackclubId: true,
} as const;

/** What two accounts have, before one goes into the other. */
async function getMergePreview(sourceId: string, targetId: string) {
  ensure(sourceId !== targetId, "Choose two different users");
  const find = (id: string) =>
    db.query.users.findFirst({
      where: eq(users.id, id),
      columns: {
        ...accountColumns,
        bio: true,
        socialLinks: true,
        storageLimit: true,
        createdAt: true,
      },
    });
  const [source, target] = await Promise.all([find(sourceId), find(targetId)]);
  ensure(source && target, "User not found", 404);

  // One query per table. Joined together they'd multiply each other.
  const both = [sourceId, targetId];
  const mine = (
    column: typeof media.uploadedById | typeof users.id,
    id: string,
  ) => sql<number>`count(*) filter (where ${column} = ${id})`.mapWith(Number);
  const [uploads, mentions, attendance] = await Promise.all([
    db
      .select({
        eventId: media.eventId,
        source: mine(media.uploadedById, sourceId),
        target: mine(media.uploadedById, targetId),
      })
      .from(media)
      .where(inArray(media.uploadedById, both))
      .groupBy(media.eventId),
    db
      .select({
        eventId: media.eventId,
        source: mine(mediaMentions.userId as never, sourceId),
        target: mine(mediaMentions.userId as never, targetId),
      })
      .from(mediaMentions)
      .innerJoin(media, eq(media.id, mediaMentions.mediaId))
      .where(inArray(mediaMentions.userId, both))
      .groupBy(media.eventId),
    db
      .select({
        eventId: eventParticipants.eventId,
        source: mine(eventParticipants.userId as never, sourceId),
        target: mine(eventParticipants.userId as never, targetId),
      })
      .from(eventParticipants)
      .where(inArray(eventParticipants.userId, both))
      .groupBy(eventParticipants.eventId),
  ]);
  const ids = [
    ...new Set(
      [...uploads, ...mentions, ...attendance].map((row) => row.eventId),
    ),
  ];
  const albums = ids.length
    ? await db
        .select({ id: events.id, name: events.name })
        .from(events)
        .where(inArray(events.id, ids))
        .orderBy(asc(events.name))
    : [];
  const none = { source: 0, target: 0 };
  const of = (rows: typeof uploads, eventId: string) => {
    const row = rows.find((item) => item.eventId === eventId);
    return row ? { source: row.source, target: row.target } : none;
  };
  const [likes, comments, keys, exports] = await Promise.all([
    db.$count(mediaLikes, eq(mediaLikes.userId, sourceId)),
    db.$count(mediaComments, eq(mediaComments.userId, sourceId)),
    db.$count(apiKeys, eq(apiKeys.userId, sourceId)),
    db.$count(dataExports, eq(dataExports.userId, sourceId)),
  ]);
  return {
    source,
    target,
    albums: albums.map((album) => ({
      ...album,
      uploads: of(uploads, album.id),
      mentions: of(mentions, album.id),
      attendance: of(attendance, album.id),
    })),
    totals: { likes, comments, keys, exports },
  };
}
export type MergePreview = Awaited<ReturnType<typeof getMergePreview>>;

// ---------------------------------------------------------- moderation ----

const person = { columns: publicUserColumns } as const;

const getReports = () =>
  db.query.reports.findMany({
    orderBy: [desc(reports.createdAt)],
    limit: 500,
    with: {
      reporter: person,
      resolvedBy: person,
      media: {
        columns: { id: true, filename: true, mimeType: true, caption: true },
        with: {
          uploadedBy: person,
          event: { columns: { name: true, slug: true } },
        },
      },
    },
  });
export type Report = Awaited<ReturnType<typeof getReports>>[number];

const getBlurRequests = () =>
  db.query.blurRequests.findMany({
    orderBy: [desc(blurRequests.createdAt)],
    limit: 500,
    columns: {
      id: true,
      status: true,
      source: true,
      regions: true,
      createdAt: true,
      resolvedAt: true,
    },
    with: {
      requester: person,
      media: {
        columns: { id: true, filename: true, width: true, height: true },
        with: {
          uploadedBy: person,
          event: { columns: { name: true, slug: true } },
        },
      },
    },
  });
export type BlurRequest = Awaited<ReturnType<typeof getBlurRequests>>[number];

const getApiKeys = () =>
  db.query.apiKeys.findMany({
    orderBy: [desc(apiKeys.createdAt)],
    columns: {
      id: true,
      name: true,
      note: true,
      canUpload: true,
      isAdmin: true,
      isRevoked: true,
      lastUsedAt: true,
      createdAt: true,
    },
    with: { user: person },
  });
export type AdminApiKey = Awaited<ReturnType<typeof getApiKeys>>[number];

export { getApiKeys, getBlurRequests, getReports };

const PAGE = 50;

export async function getAuditLog(text: string, offset: number) {
  const term = `%${escapeLike(text)}%`;
  const where = text
    ? or(
        sql`${auditLogs.action}::text ilike ${term}`,
        ilike(auditLogs.resourceType, term),
        ilike(auditLogs.resourceId, term),
        ilike(auditLogs.ipAddress, term),
        ilike(auditLogs.userAgent, term),
        sql`${auditLogs.details}::text ilike ${term}`,
      )
    : undefined;
  const [total, entries] = await Promise.all([
    db.$count(auditLogs, where),
    db.query.auditLogs.findMany({
      where,
      orderBy: [desc(auditLogs.createdAt)],
      limit: PAGE,
      offset,
      with: { user: { columns: accountColumns } },
    }),
  ]);
  return { total, entries };
}
export type AuditEntry = Awaited<
  ReturnType<typeof getAuditLog>
>["entries"][number];

async function getStorageStats() {
  const [files, albums, people] = await Promise.all([
    scanStorage(),
    db
      .select({
        id: events.id,
        name: events.name,
        count: count(),
        size: bytes,
      })
      .from(media)
      .innerJoin(events, eq(events.id, media.eventId))
      .groupBy(events.id)
      .orderBy(desc(bytes))
      .limit(50),
    db
      .select({
        id: users.id,
        handle: users.handle,
        preferredName: users.preferredName,
        email: users.email,
        storageLimit: users.storageLimit,
        isGlobalAdmin: users.isGlobalAdmin,
        count: count(),
        size: bytes,
      })
      .from(media)
      .innerJoin(users, eq(users.id, media.uploadedById))
      .groupBy(users.id)
      .orderBy(desc(bytes))
      .limit(50),
  ]);
  return {
    ...files,
    albums,
    people: people.map(({ handle, preferredName, ...row }) => ({
      ...row,
      name: getUserDisplayName({ handle, preferredName }),
    })),
  };
}
export type StorageStats = Awaited<ReturnType<typeof getStorageStats>>;

export const adminQueries = {
  auditLog: defineAdminQuery(
    z.object({ text: searchText, offset: z.number().int().min(0).max(1e6) }),
    (_viewer, { text, offset }) => getAuditLog(text, offset),
  ),
  storageStats: defineAdminQuery(nothing, getStorageStats),
  mergePreview: defineAdminQuery(
    z.object({ sourceId: z.guid(), targetId: z.guid() }),
    (_viewer, { sourceId, targetId }) => getMergePreview(sourceId, targetId),
  ),
  /** Any account, by anything we know about it. */
  accounts: defineAdminQuery(
    z.object({ text: searchText, except: z.guid().optional() }),
    async (_viewer, { text, except }) => {
      const term = `%${escapeLike(text)}%`;
      if (!text) return [];
      return db.query.users.findMany({
        where: and(
          isNull(users.deletedAt),
          ne(users.id, PENDING_OWNER_ID),
          except ? ne(users.id, except) : undefined,
          or(
            ilike(users.name, term),
            ilike(users.preferredName, term),
            ilike(users.email, term),
            ilike(users.handle, term),
            ilike(users.slackId, term),
            ilike(users.hackclubId, term),
          ),
        ),
        columns: accountColumns,
        limit: 10,
      });
    },
  ),
  /** Both versions of a photo, to decide with. */
  blurRequestImages: defineAdminQuery(z.guid(), async (_viewer, requestId) => {
    const request = await db.query.blurRequests.findFirst({
      where: eq(blurRequests.id, requestId),
      columns: { status: true, blurredS3Key: true },
      with: { media: { columns: { s3Key: true } } },
    });
    ensure(request, "Request not found", 404);
    ensure(
      request.status === "pending",
      "This request was already resolved",
      409,
    );
    const [original, blurred] = await Promise.all([
      signDownload(request.media.s3Key),
      signDownload(request.blurredS3Key),
    ]);
    return { original, blurred };
  }),
};
