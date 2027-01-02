import "server-only";
import { and, count, desc, eq, like, sql } from "drizzle-orm";
import { z } from "zod";
import { eventVisibleTo } from "@/server/auth/permissions";
import type { Viewer } from "@/server/auth/viewer";
import { db } from "@/server/db";
import {
  eventFaceIndexes,
  events,
  faceMatchSuggestions,
  facePrivacyPreferences,
  faceScans,
  media,
  mediaFaceScans,
  mediaMentions,
} from "@/server/db/schema";
import {
  faceIndexProgress,
  getFaceSystemSettings,
} from "@/server/faces/indexing";
import { vision } from "@/server/faces/vision-client";
import {
  defineAdminQuery,
  defineQuery,
  defineUserQuery,
  nothing,
} from "@/server/query";
import { visibleEvent } from "../albums/access";

const DEFAULTS = {
  matchingEnabled: false,
  autoSuggestionsEnabled: true,
  hideProfile: false,
  hideMentions: false,
  hideAiSuggestions: true,
};

export async function getPrivacyOverview({ id: userId }: Viewer) {
  const [preferences, scans, suggestions, mentions] = await Promise.all([
    db.query.facePrivacyPreferences.findFirst({
      where: eq(facePrivacyPreferences.userId, userId),
      columns: {
        matchingEnabled: true,
        autoSuggestionsEnabled: true,
        hideProfile: true,
        hideMentions: true,
        hideAiSuggestions: true,
      },
    }),
    db.$count(faceScans, eq(faceScans.userId, userId)),
    db.$count(faceMatchSuggestions, eq(faceMatchSuggestions.userId, userId)),
    db.$count(mediaMentions, eq(mediaMentions.userId, userId)),
  ]);
  return {
    preferences: preferences ?? DEFAULTS,
    counts: { scans, suggestions, mentions },
  };
}
export type PrivacyOverview = Awaited<ReturnType<typeof getPrivacyOverview>>;

/** Only ever your own. Even admins can't look at someone else's. */
const getMySuggestions = (viewer: Viewer) =>
  db
    .select({
      id: faceMatchSuggestions.id,
      mediaId: media.id,
      filename: media.filename,
      width: media.width,
      height: media.height,
      album: events.name,
      slug: events.slug,
    })
    .from(faceMatchSuggestions)
    .innerJoin(media, eq(media.id, faceMatchSuggestions.mediaId))
    .innerJoin(events, eq(events.id, media.eventId))
    .where(
      and(
        eq(faceMatchSuggestions.userId, viewer.id),
        eq(faceMatchSuggestions.status, "pending"),
        eventVisibleTo(viewer),
      ),
    )
    .orderBy(desc(faceMatchSuggestions.createdAt));
export type FaceSuggestion = Awaited<
  ReturnType<typeof getMySuggestions>
>[number];

async function getFaceAdminState() {
  const [settings, queue, albums, scans] = await Promise.all([
    getFaceSystemSettings(),
    // The page still has to work when the worker doesn't.
    vision.queue().catch(() => null),
    db
      .select({
        id: events.id,
        name: events.name,
        enabled: sql<boolean>`coalesce(${eventFaceIndexes.enabled}, false)`,
        status: sql<string>`coalesce(${eventFaceIndexes.status}::text, 'disabled')`,
        imageCount: count(media.id),
      })
      .from(events)
      .leftJoin(eventFaceIndexes, eq(eventFaceIndexes.eventId, events.id))
      .leftJoin(
        media,
        and(eq(media.eventId, events.id), like(media.mimeType, "image/%")),
      )
      .groupBy(events.id, eventFaceIndexes.eventId)
      .orderBy(sql`${events.eventDate} desc nulls last`)
      .limit(500),
    db
      .select({
        eventId: media.eventId,
        status: mediaFaceScans.status,
        count: count(),
      })
      .from(mediaFaceScans)
      .innerJoin(media, eq(media.id, mediaFaceScans.mediaId))
      .groupBy(media.eventId, mediaFaceScans.status),
  ]);
  const byEvent = Map.groupBy(scans, (row) => row.eventId);
  return {
    settings,
    queue,
    events: albums.map((album) => ({
      ...album,
      scans: Object.fromEntries(
        (byEvent.get(album.id) ?? []).map((row) => [row.status, row.count]),
      ),
    })),
  };
}

export const faceQueries = {
  privacy: defineUserQuery(nothing, getPrivacyOverview),
  faceSuggestions: defineUserQuery(nothing, getMySuggestions),
  faceProgress: defineQuery(z.guid(), async (viewer, eventId) => {
    await visibleEvent(viewer, eventId);
    return faceIndexProgress(eventId);
  }),
  faceAdmin: defineAdminQuery(nothing, getFaceAdminState),
};
