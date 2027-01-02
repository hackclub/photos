import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getAccessibleEventIds, getUserContext } from "@/server/auth/policy";
import { getSession } from "@/server/auth/session";
import { db } from "@/server/db";
import {
  eventFaceIndexes,
  events,
  faceMatchSuggestions,
  facePrivacyPreferences,
  faceScans,
  media,
} from "@/server/db/schema";
import {
  getFaceSystemSettings,
  searchFaceScanInEvent,
} from "@/server/faces/indexing";
import { logger } from "@/server/logger";
import { rateLimit } from "@/server/rate-limit";

const MAX_EVENTS = 300;
const CONCURRENCY = 6;
const SAMPLE = 8;

/**
 * Looks for the person across every album they can see, not only the ones they
 * joined. Used by onboarding to show "we already found N photos of you".
 */
export async function POST(request: Request) {
  const session = await getSession();
  const user = await getUserContext(session?.id);
  if (!session?.id || !user || user.isBanned) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const limited = await rateLimit(`face_discover:${user.id}`, {
    limit: 20,
    window: 10 * 60,
    failOpen: process.env.NODE_ENV !== "production",
  });
  if (!limited.success) {
    return NextResponse.json(
      { error: "Try again in a moment" },
      { status: 429 },
    );
  }
  const body = (await request.json().catch(() => null)) as {
    scanId?: string;
    full?: boolean;
  } | null;
  const [scan, preferences] = await Promise.all([
    db.query.faceScans.findFirst({
      where: and(
        eq(faceScans.userId, user.id),
        eq(faceScans.status, "ready"),
        body?.scanId
          ? eq(faceScans.id, body.scanId)
          : eq(faceScans.isActive, true),
      ),
    }),
    db.query.facePrivacyPreferences.findFirst({
      where: eq(facePrivacyPreferences.userId, user.id),
      columns: { matchingEnabled: true, autoSuggestionsEnabled: true },
    }),
  ]);
  if (!scan)
    return NextResponse.json({ error: "Face scan not found" }, { status: 404 });
  if (!preferences?.matchingEnabled) {
    return NextResponse.json(
      { error: "Face matching is turned off" },
      { status: 403 },
    );
  }

  const indexed = await db
    .select({
      id: events.id,
      name: events.name,
      slug: events.slug,
      visibility: events.visibility,
      seriesId: events.seriesId,
      threshold: eventFaceIndexes.blurThreshold,
    })
    .from(eventFaceIndexes)
    .innerJoin(events, eq(events.id, eventFaceIndexes.eventId))
    .where(
      and(
        eq(eventFaceIndexes.enabled, true),
        isNotNull(eventFaceIndexes.galleryId),
      ),
    )
    .limit(MAX_EVENTS * 3);
  const accessible = await getAccessibleEventIds(user.id, indexed);
  const searchable = indexed
    .filter((event) => accessible.has(event.id))
    .slice(0, MAX_EVENTS);

  const found: {
    mediaId: string;
    detectionId: string;
    eventId: string;
    similarity: number;
  }[] = [];
  let cursor = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (cursor < searchable.length) {
        const event = searchable[cursor++];
        try {
          const matches = await searchFaceScanInEvent({
            userId: user.id,
            scanId: scan.id,
            eventId: event.id,
            minSimilarity: event.threshold,
            persistSuggestions: false,
          });
          for (const match of matches) {
            found.push({
              mediaId: match.mediaId,
              detectionId: match.detectionId,
              eventId: event.id,
              similarity: match.similarity,
            });
          }
        } catch (error) {
          logger.warn("Face discovery skipped an album", error);
        }
      }
    }),
  );

  // Keep only photos that still exist.
  const ids = [...new Set(found.map((item) => item.mediaId))];
  const live = new Set<string>();
  for (let i = 0; i < ids.length; i += 1000) {
    const rows = await db
      .select({ id: media.id })
      .from(media)
      .where(inArray(media.id, ids.slice(i, i + 1000)));
    for (const row of rows) live.add(row.id);
  }
  const best = new Map<string, (typeof found)[number]>();
  for (const item of found) {
    if (!live.has(item.mediaId)) continue;
    const current = best.get(item.mediaId);
    if (!current || item.similarity > current.similarity)
      best.set(item.mediaId, item);
  }
  const photos = [...best.values()].sort((a, b) => b.similarity - a.similarity);

  // Matches here already cleared each album's strict (blur) threshold, so they
  // are confident enough to feed the user's suggestions. Upsert only: never
  // delete, so lower-confidence suggestions from album refreshes survive.
  const settings = await getFaceSystemSettings();
  if (settings.autoSuggestions && preferences.autoSuggestionsEnabled) {
    const confident = found.filter((item) => live.has(item.mediaId));
    for (const item of confident) {
      try {
        await db
          .insert(faceMatchSuggestions)
          .values({
            userId: user.id,
            faceScanId: scan.id,
            detectionId: item.detectionId,
            mediaId: item.mediaId,
            similarity: item.similarity,
          })
          .onConflictDoUpdate({
            target: [
              faceMatchSuggestions.userId,
              faceMatchSuggestions.detectionId,
            ],
            set: {
              faceScanId: scan.id,
              similarity: item.similarity,
              updatedAt: new Date(),
            },
          });
      } catch (error) {
        logger.warn("Face discovery could not save a suggestion", error);
      }
    }
  }
  const byEvent = new Map<string, number>();
  for (const photo of photos)
    byEvent.set(photo.eventId, (byEvent.get(photo.eventId) ?? 0) + 1);
  const eventById = new Map(searchable.map((event) => [event.id, event]));

  return NextResponse.json({
    count: photos.length,
    events: [...byEvent.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([id, count]) => ({
        name: eventById.get(id)?.name ?? "",
        slug: eventById.get(id)?.slug ?? "",
        count,
      })),
    eventCount: byEvent.size,
    ...(body?.full ? { ids: photos.slice(0, 500).map((p) => p.mediaId) } : {}),
    photos: photos.slice(0, SAMPLE).map((photo) => ({
      id: photo.mediaId,
      slug: eventById.get(photo.eventId)?.slug ?? "",
    })),
  });
}
