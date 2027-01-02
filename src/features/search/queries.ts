import "server-only";
import { and, desc, ilike, isNotNull, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getLibraryPage } from "@/features/gallery/queries";
import { publicUserColumns, toPublicUser } from "@/lib/user-display";
import { eventVisibleTo, seriesVisibleTo } from "@/server/auth/permissions";
import { hasAdminAccess, type Viewer } from "@/server/auth/viewer";
import { db } from "@/server/db";
import { events, series, users } from "@/server/db/schema";
import { ensure } from "@/server/errors";
import {
  defineQuery,
  defineUserQuery,
  escapeLike,
  searchText,
} from "@/server/query";

const SHORTEST = 2;
/** People who merged their account live on as the one it went into. */
const isReal = and(
  isNull(users.migrationMode),
  isNull(users.deletedAt),
  isNotNull(users.handle),
);

/** Whoever's name or handle has this in it, those it starts with first. */
export async function searchPeople(
  viewer: Viewer | null,
  text: string,
  limit = 8,
) {
  if (!viewer || viewer.isBanned) return [];
  const term = escapeLike(text.replace(/^@/, ""));
  const rows = await db.query.users.findMany({
    where: and(
      isReal,
      or(
        ilike(users.handle, `%${term}%`),
        ilike(users.preferredName, `%${term}%`),
      ),
    ),
    columns: publicUserColumns,
    orderBy: [
      desc(ilike(users.handle, `${term}%`)),
      desc(ilike(users.preferredName, `${term}%`)),
      users.handle,
    ],
    limit,
  });
  return rows.map(toPublicUser);
}

const findAlbums = (viewer: Viewer | null, text: string, limit: number) => {
  const term = `%${escapeLike(text)}%`;
  return db.query.events.findMany({
    where: and(
      eventVisibleTo(viewer),
      or(
        ilike(events.name, term),
        ilike(events.slug, term),
        ilike(events.location, term),
        ilike(events.locationCity, term),
      ),
    ),
    columns: { id: true, name: true, slug: true, eventDate: true },
    orderBy: sql`${events.eventDate} desc nulls last`,
    limit,
  });
};

const findFolders = (viewer: Viewer | null, text: string, limit: number) => {
  const term = `%${escapeLike(text)}%`;
  return db.query.series.findMany({
    where: and(
      seriesVisibleTo(viewer),
      or(ilike(series.name, term), ilike(series.slug, term)),
    ),
    columns: { id: true, name: true, slug: true },
    orderBy: [desc(series.createdAt)],
    limit,
  });
};

const monthYear = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export type Suggestion = {
  /** What goes after `key:`. With the @, for people. */
  value: string;
  label: string;
  hint?: string;
  user?: Awaited<ReturnType<typeof searchPeople>>[number];
};

export const searchQueries = {
  /** For the search box: a few of everything. */
  search: defineQuery(searchText, async (viewer, text) => {
    if (text.length < SHORTEST) {
      return { people: [], albums: [], folders: [], photos: [] };
    }
    const [people, albums, folders, photos] = await Promise.all([
      searchPeople(viewer, text, 5),
      findAlbums(viewer, text, 5),
      findFolders(viewer, text, 5),
      getLibraryPage(viewer, {
        scope: { kind: "all" },
        filters: { text },
        sort: "uploaded",
        limit: 10,
      }),
    ]);
    return { people, albums, folders, photos: photos.items };
  }),

  people: defineUserQuery(searchText, async (viewer, text) =>
    text.length < SHORTEST ? [] : searchPeople(viewer, text),
  ),

  /** What could go after `from:`, `with:`, `in:` and `folder:`. */
  suggest: defineQuery(
    z.object({ kind: z.enum(["person", "album", "folder"]), text: searchText }),
    async (viewer, { kind, text }): Promise<Suggestion[]> => {
      if (viewer?.isBanned) return [];
      if (kind === "person") {
        return (await searchPeople(viewer, text)).map((user) => ({
          value: `@${user.handle}`,
          label: user.name,
          hint: `@${user.handle}`,
          user,
        }));
      }
      const term = text.replace(/^#/, "");
      if (kind === "folder") {
        return (await findFolders(viewer, term, 8)).map((folder) => ({
          value: folder.slug,
          label: folder.name,
          hint: "Folder",
        }));
      }
      return (await findAlbums(viewer, term, 8)).map((album) => ({
        value: album.slug,
        label: album.name,
        hint: album.eventDate ? monthYear.format(album.eventDate) : undefined,
      }));
    },
  ),

  /** Who has these Slack IDs. For importing album admins. */
  peopleBySlackId: defineUserQuery(
    z.array(z.string()).max(500),
    async (viewer, slackIds) => {
      ensure(hasAdminAccess(viewer), "Forbidden", 403);
      if (slackIds.length === 0) return [];
      const rows = await db.query.users.findMany({
        where: (user, { inArray }) =>
          and(isNull(user.migrationMode), inArray(user.slackId, slackIds)),
        columns: publicUserColumns,
      });
      return rows.map(toPublicUser);
    },
  ),
};
