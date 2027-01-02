import { eq } from "drizzle-orm";
import {
  canManageEvent,
  canManageSeries,
  canViewEvent,
} from "@/server/auth/permissions";
import type { Viewer } from "@/server/auth/viewer";
import { db } from "@/server/db";
import { events, series } from "@/server/db/schema";
import { ensure } from "@/server/errors";

export async function visibleEvent(viewer: Viewer | null, eventId: string) {
  const event = await db.query.events.findFirst({
    where: eq(events.id, eventId),
  });
  ensure(event, "Album not found", 404);
  ensure(await canViewEvent(viewer, event), "Forbidden", 403);
  return event;
}

export async function managedEvent(viewer: Viewer, eventId: string) {
  const event = await db.query.events.findFirst({
    where: eq(events.id, eventId),
  });
  ensure(event, "Album not found", 404);
  ensure(canManageEvent(viewer, event), "Forbidden", 403);
  return event;
}

export async function managedSeries(viewer: Viewer, seriesId: string) {
  const folder = await db.query.series.findFirst({
    where: eq(series.id, seriesId),
  });
  ensure(folder, "Folder not found", 404);
  ensure(canManageSeries(viewer, folder), "Forbidden", 403);
  return folder;
}
