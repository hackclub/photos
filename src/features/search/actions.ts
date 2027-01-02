"use server";
import {
  and,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { taggedMediaIds } from "@/features/gallery/tagged";
import { toClientMedia } from "@/lib/client-media";
import type { MediaItem } from "@/lib/media-types";
import { type PublicUser, toPublicUser } from "@/lib/user-display";
import {
  augmentMediaWithPermissions,
  can,
  getAccessibleEventIds,
  getUserContext,
} from "@/server/auth/policy";
import { getSession } from "@/server/auth/session";
import { db } from "@/server/db";
import { events, media, series, users } from "@/server/db/schema";
import { logger } from "@/server/logger";
import { getMediaProxyUrl } from "@/server/media/storage";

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
