import { formatDistanceToNowStrict } from "date-fns";
import { and, count, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import Link from "next/link";
import UserAvatar from "@/components/ui/UserAvatar";
import { db } from "@/lib/db";
import {
  auditLogs,
  blurRequests,
  faceMatchSuggestions,
  facePrivacyPreferences,
  faceScans,
  users,
} from "@/lib/db/schema";
import { getUserDisplayName } from "@/lib/user-display";

const MONTH = 30 * 24 * 60 * 60 * 1000;

/** Everyone who has face search on right now, whoever used it last first. */
async function getPeople() {
  const people = await db
    .select({
      id: users.id,
      preferredName: users.preferredName,
      handle: users.handle,
      slackId: users.slackId,
    })
    .from(faceScans)
    .innerJoin(users, eq(users.id, faceScans.userId))
    .innerJoin(
      facePrivacyPreferences,
      eq(facePrivacyPreferences.userId, faceScans.userId),
    )
    .where(
      and(
        eq(faceScans.isActive, true),
        eq(faceScans.status, "ready"),
        eq(facePrivacyPreferences.matchingEnabled, true),
        isNull(users.deletedAt),
      ),
    );
  if (people.length === 0) return [];
  const ids = people.map((person) => person.id);
  const [searches, tags, blurs] = await Promise.all([
    db
      .select({
        id: auditLogs.userId,
        count: count(),
        last: sql<Date | null>`max(${auditLogs.createdAt})`.mapWith(
          auditLogs.createdAt,
        ),
      })
      .from(auditLogs)
      .where(
        and(
          inArray(auditLogs.userId, ids),
          eq(auditLogs.action, "view"),
          inArray(auditLogs.resourceType, ["face_search", "face_find"]),
        ),
      )
      .groupBy(auditLogs.userId),
    db
      .select({ id: faceMatchSuggestions.userId, count: count() })
      .from(faceMatchSuggestions)
      .where(
        and(
          inArray(faceMatchSuggestions.userId, ids),
          eq(faceMatchSuggestions.status, "accepted"),
        ),
      )
      .groupBy(faceMatchSuggestions.userId),
    db
      .select({ id: blurRequests.requesterId, count: count() })
      .from(blurRequests)
      .where(
        and(
          inArray(blurRequests.requesterId, ids),
          ne(blurRequests.source, "manual"),
        ),
      )
      .groupBy(blurRequests.requesterId),
  ]);
  const searchesOf = new Map(searches.map((row) => [row.id, row]));
  const tagsOf = new Map(tags.map((row) => [row.id, row.count]));
  const blursOf = new Map(blurs.map((row) => [row.id, row.count]));
  return people
    .map((person) => ({
      ...person,
      name: getUserDisplayName(person),
      searches: searchesOf.get(person.id)?.count ?? 0,
      last: searchesOf.get(person.id)?.last ?? null,
      tags: tagsOf.get(person.id) ?? 0,
      blurs: blursOf.get(person.id) ?? 0,
    }))
    .sort(
      (a, b) =>
        (b.last?.getTime() ?? 0) - (a.last?.getTime() ?? 0) ||
        a.name.localeCompare(b.name),
    );
}

const many = (n: number, one: string, more: string) =>
  n ? [`${n.toLocaleString("en-US")} ${n === 1 ? one : more}`] : [];

export default async function Adoption() {
  const people = await getPeople();
  const recent = people.filter(
    ({ last }) => last && Date.now() - last.getTime() < MONTH,
  ).length;
  return (
    <section className="mb-6">
      <h2 className="lettering text-xl leading-tight text-ink">Adoption</h2>
      <p className="mb-3 mt-0.5 text-[13px] text-ink-2">
        {people.length === 0
          ? "Nobody has face search on yet."
          : `${people.length.toLocaleString("en-US")} ${people.length === 1 ? "person has" : "people have"} face search on. ${recent.toLocaleString("en-US")} used it in the last 30 days.`}
      </p>
      {people.length > 0 ? (
        <ul className="grid max-h-72 gap-x-2 overflow-y-auto rounded-panel bg-surface p-2 sm:grid-cols-2 lg:grid-cols-3">
          {people.map((person) => {
            const used = [
              ...many(person.searches, "search", "searches"),
              ...many(person.tags, "tag", "tags"),
              ...many(person.blurs, "blur", "blurs"),
            ].join(", ");
            return (
              <li key={person.id} className="min-w-0">
                <Link
                  href={`/users/${person.handle || person.id}`}
                  prefetch={false}
                  className="flex items-center gap-2.5 rounded-ctl px-2 py-1.5 transition-colors hover:bg-raised"
                >
                  <UserAvatar user={person} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium leading-tight text-ink">
                      {person.name}
                    </span>
                    <span className="block truncate text-xs text-ink-2">
                      {used || "Not used yet"}
                    </span>
                  </span>
                  {person.last ? (
                    <span className="shrink-0 text-xs text-ink-3">
                      {formatDistanceToNowStrict(person.last, {
                        addSuffix: true,
                      })}
                    </span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
