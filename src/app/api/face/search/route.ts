import { inArray } from "drizzle-orm";
import { z } from "zod";
import { visibleEvent } from "@/features/albums/access";
import { auditLog } from "@/server/audit";
import { db } from "@/server/db";
import { mediaFaceDetections } from "@/server/db/schema";
import { ensure } from "@/server/errors";
import { ensureMatchingEnabled } from "@/server/faces/enroll";
import {
  ensureEventFaceIndex,
  faceIndexProgress,
  queuePendingScans,
  syncFaceJobs,
} from "@/server/faces/indexing";
import {
  ensureBlurQuality,
  findFaceScan,
  searchAlbum,
} from "@/server/faces/matching";
import { userRoute } from "@/server/http";
import { enforceRateLimit } from "@/server/rate-limit";

const body = z.object({
  eventId: z.guid(),
  scanId: z.guid().optional(),
  mode: z.enum(["filter", "blur"]).default("filter"),
  /** Asking again while the album is still being looked through. */
  poll: z.boolean().default(false),
});

/** Photos of an album with the person in them who's asking. */
export const POST = userRoute("Searching for a face", async (input) => {
  const { request, viewer } = input;
  await enforceRateLimit(`face_search:${viewer.id}`, {
    limit: 120,
    window: 600,
    message: "Too many face searches",
  });
  const parsed = body.safeParse(await request.json().catch(() => null));
  ensure(parsed.success, "Invalid request");
  const { eventId, scanId, mode, poll } = parsed.data;
  await visibleEvent(viewer, eventId);

  const scan = await findFaceScan(viewer.id, scanId);
  ensure(scan, "Face scan not found", 404);
  await ensureMatchingEnabled(viewer.id);
  if (mode === "blur") ensureBlurQuality(scan);

  const index = await ensureEventFaceIndex(eventId);
  ensure(index.enabled, "Face indexing is disabled for this event", 409);
  if (!poll) await queuePendingScans({ eventId });
  await syncFaceJobs(100);

  const [found, progress] = await Promise.all([
    searchAlbum(scan, eventId, mode === "blur" ? "blur" : "suggestion"),
    faceIndexProgress(eventId),
  ]);
  const faces = found.length
    ? await db.query.mediaFaceDetections.findMany({
        where: inArray(
          mediaFaceDetections.id,
          found.map((match) => match.detectionId),
        ),
        columns: {
          id: true,
          boxX: true,
          boxY: true,
          boxWidth: true,
          boxHeight: true,
        },
      })
    : [];
  const byId = new Map(faces.map((face) => [face.id, face]));
  const matches = found.flatMap((match) => {
    const face = byId.get(match.detectionId);
    if (!face) return [];
    const region = {
      x: face.boxX,
      y: face.boxY,
      width: face.boxWidth,
      height: face.boxHeight,
    };
    return { ...match, region };
  });
  if (!poll) {
    await auditLog(viewer.id, "view", "face_search", scan.id, {
      eventId,
      mode,
      matches: matches.length,
    });
  }
  return { scanId: scan.id, matches, progress };
});
