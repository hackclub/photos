import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { forEachLimit } from "@/lib/concurrency";
import { eventVisibleTo } from "@/server/auth/permissions";
import { db } from "@/server/db";
import { eventFaceIndexes, events, media } from "@/server/db/schema";
import { ensure } from "@/server/errors";
import { ensureMatchingEnabled } from "@/server/faces/enroll";
import { getFaceSystemSettings } from "@/server/faces/indexing";
import {
  type FaceMatch,
  findFaceScan,
  saveSuggestions,
  searchAlbum,
} from "@/server/faces/matching";
import { userRoute } from "@/server/http";
import { logger } from "@/server/logger";
import { enforceRateLimit } from "@/server/rate-limit";

const MAX_ALBUMS = 300;
const body = z.object({
  scanId: z.guid().optional(),
  /** All the photos, not only the first few. */
  full: z.boolean().default(false),
});

/** Looks for someone in every album they can open, joined or not. */
export const POST = userRoute("Finding someone everywhere", async (input) => {
  const { request, viewer } = input;
  await enforceRateLimit(`face_discover:${viewer.id}`, {
    limit: 20,
    window: 600,
    message: "Try again in a moment",
  });
  const parsed = body.safeParse((await request.json().catch(() => null)) ?? {});
  ensure(parsed.success, "Invalid request");
  const scan = await findFaceScan(viewer.id, parsed.data.scanId);
  ensure(scan, "Face scan not found", 404);
  const preferences = await ensureMatchingEnabled(viewer.id);

  const albums = await db
    .select({ id: events.id, name: events.name, slug: events.slug })
    .from(eventFaceIndexes)
    .innerJoin(events, eq(events.id, eventFaceIndexes.eventId))
    .where(
      and(
        eq(eventFaceIndexes.enabled, true),
        isNotNull(eventFaceIndexes.galleryId),
        eventVisibleTo(viewer),
      ),
    )
    .limit(MAX_ALBUMS);
  const albumById = new Map(albums.map((album) => [album.id, album]));

  // With the strict threshold: nobody gets to check these one by one.
  const found: FaceMatch[] = [];
  await forEachLimit(albums, 6, async (album) => {
    try {
      found.push(...(await searchAlbum(scan, album.id, "blur")));
    } catch (error) {
      logger.warn("Face discovery skipped an album", error);
    }
  });
  const rows = found.length
    ? await db
        .select({ id: media.id, eventId: media.eventId })
        .from(media)
        .where(inArray(media.id, [...new Set(found.map((m) => m.mediaId))]))
    : [];
  const albumOf = new Map(
    rows.map((row) => [row.id, albumById.get(row.eventId)]),
  );
  const live = found.filter((match) => albumOf.get(match.mediaId));

  const settings = await getFaceSystemSettings();
  if (settings.autoSuggestions && preferences.autoSuggestionsEnabled) {
    await saveSuggestions(viewer.id, scan.id, live);
  }

  const mediaIds = [
    ...new Set(
      live
        .toSorted((a, b) => b.similarity - a.similarity)
        .map((match) => match.mediaId),
    ),
  ];
  const byAlbum = [...Map.groupBy(mediaIds, (id) => albumOf.get(id))].sort(
    ([, a], [, b]) => b.length - a.length,
  );
  return {
    count: mediaIds.length,
    eventCount: byAlbum.length,
    events: byAlbum.slice(0, 4).map(([album, ids]) => ({
      name: album?.name ?? "",
      slug: album?.slug ?? "",
      count: ids.length,
    })),
    ...(parsed.data.full ? { ids: mediaIds.slice(0, 500) } : {}),
    photos: mediaIds
      .slice(0, 8)
      .map((id) => ({ id, slug: albumOf.get(id)?.slug ?? "" })),
  };
});
