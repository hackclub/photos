import { and, eq, exists, inArray, or, type SQL, sql } from "drizzle-orm";
import { db } from "@/server/db";
import {
  eventParticipants,
  events,
  type media,
  series,
} from "@/server/db/schema";
import type { Viewer } from "./viewer";

/** Load at least these columns of an event before asking about it. */
export const eventAccess = {
  id: true,
  seriesId: true,
  visibility: true,
} as const;

type EventRef = Pick<
  typeof events.$inferSelect,
  "id" | "seriesId" | "visibility"
>;
type SeriesRef = Pick<typeof series.$inferSelect, "id" | "visibility">;
type MediaRef = Pick<typeof media.$inferSelect, "uploadedById"> & {
  globalAdminOnlyDelete?: boolean;
  event: Pick<EventRef, "id" | "seriesId">;
};

async function isParticipant(viewer: Viewer, eventId: string) {
  const row = await db.query.eventParticipants.findFirst({
    where: and(
      eq(eventParticipants.userId, viewer.id),
      eq(eventParticipants.eventId, eventId),
    ),
    columns: { id: true },
  });
  return Boolean(row);
}

export function canManageEvent(
  viewer: Viewer | null,
  event: Pick<EventRef, "id" | "seriesId">,
) {
  if (!viewer || viewer.isBanned) return false;
  return (
    viewer.isGlobalAdmin ||
    viewer.adminEventIds.has(event.id) ||
    (event.seriesId !== null && viewer.adminSeriesIds.has(event.seriesId))
  );
}

export async function canViewEvent(viewer: Viewer | null, event: EventRef) {
  if (viewer?.isBanned) return false;
  if (event.visibility === "public") return true;
  if (!viewer) return false;
  return (
    event.visibility === "auth_required" ||
    canManageEvent(viewer, event) ||
    isParticipant(viewer, event.id)
  );
}

export async function canUploadToEvent(
  viewer: Viewer | null,
  event: Pick<EventRef, "id" | "seriesId">,
) {
  if (!viewer || viewer.isBanned) return false;
  return canManageEvent(viewer, event) || isParticipant(viewer, event.id);
}

/** Folder admins may create albums, but only inside their own folders. */
export function canCreateEvents(viewer: Viewer | null) {
  if (!viewer || viewer.isBanned) return false;
  return viewer.isGlobalAdmin || viewer.adminSeriesIds.size > 0;
}

export function canManageSeries(
  viewer: Viewer | null,
  item: Pick<SeriesRef, "id">,
) {
  if (!viewer || viewer.isBanned) return false;
  return viewer.isGlobalAdmin || viewer.adminSeriesIds.has(item.id);
}

export function canViewSeries(viewer: Viewer | null, item: SeriesRef) {
  if (viewer?.isBanned) return false;
  if (item.visibility === "public") return true;
  if (!viewer) return false;
  return item.visibility === "auth_required" || canManageSeries(viewer, item);
}

export function canDeleteMedia(viewer: Viewer | null, item: MediaRef) {
  if (!viewer || viewer.isBanned) return false;
  if (viewer.isGlobalAdmin) return true;
  if (item.globalAdminOnlyDelete) return false;
  return item.uploadedById === viewer.id || canManageEvent(viewer, item.event);
}

export const withCanDelete = <T extends MediaRef>(
  viewer: Viewer | null,
  items: T[],
) =>
  items.map((item) => ({ ...item, canDelete: canDeleteMedia(viewer, item) }));

const nothing = sql`false`;

/** `canViewEvent` as a filter on `events`. Undefined means no limit. */
export function eventVisibleTo(viewer: Viewer | null): SQL | undefined {
  if (viewer?.isBanned) return nothing;
  if (!viewer) return eq(events.visibility, "public");
  if (viewer.isGlobalAdmin) return undefined;
  return or(
    inArray(events.visibility, ["public", "auth_required"]),
    eventManagedBy(viewer),
    exists(
      db
        .select({ one: sql`1` })
        .from(eventParticipants)
        .where(
          and(
            eq(eventParticipants.eventId, events.id),
            eq(eventParticipants.userId, viewer.id),
          ),
        ),
    ),
  );
}

/** `canManageEvent` as a filter on `events`. Undefined means no limit. */
export function eventManagedBy(viewer: Viewer): SQL | undefined {
  if (viewer.isBanned) return nothing;
  if (viewer.isGlobalAdmin) return undefined;
  const { adminEventIds, adminSeriesIds } = viewer;
  if (adminEventIds.size + adminSeriesIds.size === 0) return nothing;
  return or(
    adminEventIds.size ? inArray(events.id, [...adminEventIds]) : undefined,
    adminSeriesIds.size
      ? inArray(events.seriesId, [...adminSeriesIds])
      : undefined,
  );
}

/** `canViewSeries` as a filter on `series`. Undefined means no limit. */
export function seriesVisibleTo(viewer: Viewer | null): SQL | undefined {
  if (viewer?.isBanned) return nothing;
  if (!viewer) return eq(series.visibility, "public");
  if (viewer.isGlobalAdmin) return undefined;
  return or(
    inArray(series.visibility, ["public", "auth_required"]),
    viewer.adminSeriesIds.size
      ? inArray(series.id, [...viewer.adminSeriesIds])
      : undefined,
  );
}

/** For `inArray(media.eventId, ...)`. */
export const visibleEventIds = (viewer: Viewer | null) =>
  db.select({ id: events.id }).from(events).where(eventVisibleTo(viewer));
