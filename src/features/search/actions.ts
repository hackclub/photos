"use server";
import {
  and,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { getSession } from "@/server/auth/session";
import { db } from "@/server/db";
import { events, media, series, users } from "@/server/db/schema";
import { logger } from "@/server/logger";
import { toClientMedia } from "@/lib/client-media";
import { getMediaProxyUrl } from "@/server/media/storage";
import { taggedMediaIds } from "@/features/gallery/tagged";
import {
  augmentMediaWithPermissions,
  can,
  getAccessibleEventIds,
  getUserContext,
} from "@/server/auth/policy";
import { type PublicUser, toPublicUser } from "@/lib/user-display";
import type { MediaItem } from "@/lib/media-types";

function toSafeMedia(item: any) {
  return {
    ...toClientMedia(item, { stripLocation: true }),
    url: getMediaProxyUrl(item.id),
  };
}

type PublicUserRow = {
  id: string;
  handle: string | null;
  preferredName: string | null;
  slackId: string | null;
};

export type SearchResults = {
  users: PublicUser[];
  events: Omit<typeof events.$inferSelect, "inviteCode">[];
  series: (typeof series.$inferSelect)[];
  media: (MediaItem & { url: string })[];
};

function withoutInviteCode(event: typeof events.$inferSelect) {
  const { inviteCode: _inviteCode, ...safeEvent } = event;
  return safeEvent;
}
export async function globalSearch(query: string): Promise<{
  success: boolean;
  results?: SearchResults;
  error?: string;
}> {
  try {
    const session = await getSession();
    const user = await getUserContext(session?.id);
    if (user?.isBanned) {
      return {
        success: true,
        results: { users: [], events: [], series: [], media: [] },
      };
    }
    const trimmedQuery = query.trim();
    if (trimmedQuery.length < 2) {
      return {
        success: true,
        results: { users: [], events: [], series: [], media: [] },
      };
    }
    const searchPattern = `%${trimmedQuery}%`;
    const seriesConditions = [
      or(
        ilike(series.name, searchPattern),
        ilike(series.description, searchPattern),
      ),
      session
        ? inArray(series.visibility, ["public", "auth_required", "unlisted"])
        : eq(series.visibility, "public"),
    ];
    const eventConditions = [
      or(
        ilike(events.name, searchPattern),
        ilike(events.description, searchPattern),
        ilike(events.location, searchPattern),
      ),
      session
        ? inArray(events.visibility, ["public", "auth_required", "unlisted"])
        : eq(events.visibility, "public"),
    ];
    // Run people, folders, albums, and the access check in parallel.
    const [userResults, rawSeriesResults, rawEventResults, allEventsForAccess] =
      await Promise.all([
        session
          ? db.query.users.findMany({
              where: and(
                sql`${users.migrationMode} IS NULL`,
                or(
                  ilike(users.handle, searchPattern),
                  ilike(users.preferredName, searchPattern),
                ),
              ),
              limit: 10,
              orderBy: [desc(users.createdAt)],
              columns: {
                id: true,
                handle: true,
                preferredName: true,
                slackId: true,
              },
            })
          : Promise.resolve<PublicUserRow[]>([]),
        db.query.series.findMany({
          where: and(...seriesConditions),
          limit: 20,
          orderBy: [desc(series.createdAt)],
        }),
        db.query.events.findMany({
          where: and(...eventConditions),
          limit: 20,
          orderBy: [desc(events.createdAt)],
        }),
        db.query.events.findMany({
          columns: { id: true, visibility: true, seriesId: true },
        }),
      ]);

    const [seriesChecked, accessibleEventSet] = await Promise.all([
      Promise.all(
        rawSeriesResults.map(async (s) =>
          (await can(user, "view", "series", s)) ? s : null,
        ),
      ),
      getAccessibleEventIds(session?.id, allEventsForAccess),
    ]);
    const seriesResults = seriesChecked.filter((s) => s !== null).slice(0, 5);
    const eventResults = rawEventResults
      .filter((e) => accessibleEventSet.has(e.id))
      .slice(0, 5)
      .map(withoutInviteCode);
    const accessibleEventIds = Array.from(accessibleEventSet);
    if (accessibleEventIds.length === 0) {
      return {
        success: true,
        results: {
          users: userResults.slice(0, 5).map(toPublicUser),
          events: eventResults,
          series: seriesResults,
          media: [],
        },
      };
    }

    const matchingUserIds = userResults.map((u) => u.id);
    const mediaSearchConditions = [
      ilike(media.caption, searchPattern),
      ilike(media.filename, searchPattern),
    ];
    if (matchingUserIds.length > 0) {
      mediaSearchConditions.push(inArray(media.uploadedById, matchingUserIds));
      mediaSearchConditions.push(
        inArray(media.id, taggedMediaIds(matchingUserIds)),
      );
    }
    const mediaResults = await db.query.media.findMany({
      where: and(
        inArray(media.eventId, accessibleEventIds),
        or(isNull(media.blurStatus), ne(media.blurStatus, "pending")),
        or(...mediaSearchConditions),
      ),
      limit: 10,
      with: {
        event: true,
        uploadedBy: {
          columns: {
            id: true,
            handle: true,
            preferredName: true,
            slackId: true,
          },
        },
      },
      orderBy: [desc(media.uploadedAt)],
    });
    const filteredMedia = mediaResults.slice(0, 10);
    const finalMedia = await augmentMediaWithPermissions(
      session?.id,
      filteredMedia,
    );
    return {
      success: true,
      results: {
        users: userResults.slice(0, 5).map(toPublicUser),
        events: eventResults,
        series: seriesResults,
        media: finalMedia.map(toSafeMedia),
      },
    };
  } catch (error) {
    logger.error("Global search error:", error);
    return { success: false, error: "Failed to perform search" };
  }
}

export async function searchPeople(query: string): Promise<PublicUser[]> {
  try {
    const session = await getSession();
    const viewer = await getUserContext(session?.id);
    if (!viewer || viewer.isBanned) return [];
    const trimmed = query.trim();
    if (trimmed.length < 2) return [];
    const pattern = `%${trimmed.replace(/[%_]/g, "\\$&")}%`;
    const rows = await db.query.users.findMany({
      where: and(
        sql`${users.migrationMode} IS NULL`,
        or(ilike(users.handle, pattern), ilike(users.preferredName, pattern)),
      ),
      limit: 8,
      orderBy: [desc(users.createdAt)],
      columns: {
        id: true,
        handle: true,
        preferredName: true,
        slackId: true,
      },
    });
    return rows.map(toPublicUser);
  } catch (error) {
    logger.error("People search error:", error);
    return [];
  }
}
export type AdvancedSearchFilters = {
  type?: "all" | "photo" | "video";
  uploaderIds?: string[];
  eventIds?: string[];
  seriesIds?: string[];
  mentionedUserIds?: string[];
  dateRange?: "any" | "today" | "yesterday" | "week" | "month" | "year";
};
export async function getSearchFilterOptions() {
  try {
    const session = await getSession();
    const user = await getUserContext(session?.id);
    if (user?.isBanned) {
      return {
        success: true,
        data: {
          events: [],
          series: [],
          users: [],
        },
      };
    }
    const [allEvents, allSeries, allUsers] = await Promise.all([
      db.query.events.findMany({
        orderBy: [desc(events.createdAt)],
        columns: { id: true, name: true, visibility: true, seriesId: true },
        limit: 100,
      }),
      db.query.series.findMany({
        orderBy: [desc(series.createdAt)],
        columns: { id: true, name: true, visibility: true },
        limit: 100,
      }),
      session
        ? db.query.users.findMany({
            where: sql`${users.migrationMode} IS NULL`,
            orderBy: [desc(users.createdAt)],
            columns: {
              id: true,
              preferredName: true,
              handle: true,
              slackId: true,
            },
            limit: 100,
          })
        : Promise.resolve([]),
    ]);
    const accessibleEventIds = await getAccessibleEventIds(user?.id, allEvents);
    const visibleSeries = (
      await Promise.all(
        allSeries.map(async (s) =>
          (await can(user, "view", "series", s)) ? s : null,
        ),
      )
    ).filter((s) => s !== null);
    return {
      success: true,
      data: {
        events: allEvents.filter((event) => accessibleEventIds.has(event.id)),
        series: visibleSeries,
        users: allUsers.map(toPublicUser),
      },
    };
  } catch (error) {
    logger.error("Failed to fetch filter options:", error);
    return { success: false, error: "Failed to fetch filter options" };
  }
}
export async function advancedSearch(
  query: string,
  filters: AdvancedSearchFilters = {},
): Promise<{
  success: boolean;
  results?: SearchResults;
  error?: string;
}> {
  try {
    const session = await getSession();
    const user = await getUserContext(session?.id);
    if (user?.isBanned) {
      return {
        success: true,
        results: { users: [], events: [], series: [], media: [] },
      };
    }
    const trimmedQuery = query.trim();
    const searchPattern = `%${trimmedQuery}%`;
    let userResults: PublicUserRow[] = [];
    if ((await getUserContext(session?.id)) && trimmedQuery.length >= 2) {
      userResults = await db.query.users.findMany({
        where: and(
          sql`${users.migrationMode} IS NULL`,
          or(ilike(users.handle, searchPattern)),
        ),
        limit: 5,
        orderBy: [desc(users.createdAt)],
        columns: {
          id: true,
          handle: true,
          preferredName: true,
          slackId: true,
        },
      });
    }
    let eventResults: Omit<typeof events.$inferSelect, "inviteCode">[] = [];
    if (trimmedQuery.length >= 2) {
      const eventConditions = [
        or(
          ilike(events.name, searchPattern),
          ilike(events.description, searchPattern),
          ilike(events.location, searchPattern),
        ),
      ];
      if (session) {
        eventConditions.push(
          inArray(events.visibility, ["public", "auth_required", "unlisted"]),
        );
      } else {
        eventConditions.push(eq(events.visibility, "public"));
      }
      const rawEventResults = await db.query.events.findMany({
        where: and(...eventConditions),
        limit: 20,
        orderBy: [desc(events.createdAt)],
      });
      const accessibleEventIds = await getAccessibleEventIds(
        session?.id,
        rawEventResults,
      );
      eventResults = rawEventResults
        .filter((e) => accessibleEventIds.has(e.id))
        .slice(0, 5)
        .map(withoutInviteCode);
    }
    let seriesResults: (typeof series.$inferSelect)[] = [];
    if (trimmedQuery.length >= 2) {
      const rawSeries = await db.query.series.findMany({
        where: and(
          or(
            ilike(series.name, searchPattern),
            ilike(series.description, searchPattern),
          ),
          session
            ? inArray(series.visibility, [
                "public",
                "auth_required",
                "unlisted",
              ])
            : eq(series.visibility, "public"),
        ),
        limit: 20,
        orderBy: [desc(series.createdAt)],
      });
      seriesResults = (
        await Promise.all(
          rawSeries.map(async (item) =>
            (await can(user, "view", "series", item)) ? item : null,
          ),
        )
      )
        .filter((item) => item !== null)
        .slice(0, 6);
    }
    const mediaConditions = [];
    if (trimmedQuery.length > 0) {
      const matchingUsers = await db.query.users.findMany({
        where: and(
          sql`${users.migrationMode} IS NULL`,
          or(ilike(users.handle, searchPattern)),
        ),
        columns: { id: true },
        limit: 10,
      });
      const matchingUserIds = matchingUsers.map((u) => u.id);
      const textSearchConditions = [
        ilike(media.caption, searchPattern),
        ilike(media.filename, searchPattern),
        sql`${media.exifData}::text ILIKE ${searchPattern}`,
      ];
      if (matchingUserIds.length > 0) {
        textSearchConditions.push(inArray(media.uploadedById, matchingUserIds));
        textSearchConditions.push(
          inArray(media.id, taggedMediaIds(matchingUserIds)),
        );
      }
      mediaConditions.push(or(...textSearchConditions));
    }
    if (filters.type === "photo") {
      mediaConditions.push(ilike(media.mimeType, "image/%"));
    } else if (filters.type === "video") {
      mediaConditions.push(ilike(media.mimeType, "video/%"));
    }
    if (filters.uploaderIds && filters.uploaderIds.length > 0) {
      mediaConditions.push(inArray(media.uploadedById, filters.uploaderIds));
    }
    if (filters.eventIds && filters.eventIds.length > 0) {
      mediaConditions.push(inArray(media.eventId, filters.eventIds));
    }
    if (filters.seriesIds && filters.seriesIds.length > 0) {
      const eventsInSeries = db
        .select({ id: events.id })
        .from(events)
        .where(inArray(events.seriesId, filters.seriesIds));
      mediaConditions.push(inArray(media.eventId, eventsInSeries));
    }
    if (filters.dateRange && filters.dateRange !== "any") {
      const _now = new Date();
      const startDate = new Date();
      switch (filters.dateRange) {
        case "today":
          startDate.setHours(0, 0, 0, 0);
          break;
        case "yesterday":
          startDate.setDate(startDate.getDate() - 1);
          startDate.setHours(0, 0, 0, 0);
          break;
        case "week":
          startDate.setDate(startDate.getDate() - 7);
          break;
        case "month":
          startDate.setMonth(startDate.getMonth() - 1);
          break;
        case "year":
          startDate.setFullYear(startDate.getFullYear() - 1);
          break;
      }
      mediaConditions.push(gte(media.takenAt, startDate));
    }
    if (filters.mentionedUserIds && filters.mentionedUserIds.length > 0) {
      mediaConditions.push(
        or(
          inArray(media.uploadedById, filters.mentionedUserIds),
          inArray(media.id, taggedMediaIds(filters.mentionedUserIds)),
        ),
      );
    }
    const mediaResults = await db.query.media.findMany({
      where: and(...mediaConditions),
      limit: 500,
      with: {
        event: true,
        uploadedBy: {
          columns: {
            id: true,
            handle: true,
            preferredName: true,
            slackId: true,
          },
        },
      },
      orderBy: [
        sql`${media.takenAt} DESC NULLS LAST`,
        sql`${media.uploadedAt} DESC`,
      ],
    });
    const mediaEvents = mediaResults
      .map((m) => m.event)
      .filter(
        (e): e is NonNullable<(typeof mediaResults)[number]["event"]> => !!e,
      );
    const accessibleMediaEventIds = await getAccessibleEventIds(
      session?.id,
      mediaEvents,
    );
    const filteredMedia = mediaResults.filter(
      (m) => m.event && accessibleMediaEventIds.has(m.event.id),
    );
    const finalMedia = await augmentMediaWithPermissions(
      session?.id,
      filteredMedia,
    );
    return {
      success: true,
      results: {
        users: userResults.map(toPublicUser),
        events: eventResults,
        series: seriesResults,
        media: finalMedia.map(toSafeMedia),
      },
    };
  } catch (error) {
    logger.error("Advanced search error:", error);
    return { success: false, error: "Failed to perform advanced search" };
  }
}
