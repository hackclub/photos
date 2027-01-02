import { createHash, randomUUID } from "node:crypto";
import { and, count, eq, inArray, isNull, like, or, sql } from "drizzle-orm";
import { clamp } from "@/lib/clamp";
import { db } from "@/server/db";
import {
  eventFaceIndexes,
  events,
  faceSystemSettings,
  media,
  mediaFaceDetections,
  mediaFaceScans,
} from "@/server/db/schema";
import { logger } from "@/server/logger";
import { encryptFaceTemplate } from "./crypto";
import { refreshEventSuggestions } from "./matching";
import { type VisionFace, VisionRequestError, vision } from "./vision-client";

const MAX_ATTEMPTS = 3;
const isPhoto = like(media.mimeType, "image/%");

type Scan = typeof mediaFaceScans.$inferSelect;
type FaceIndex = typeof eventFaceIndexes.$inferSelect;

export async function getFaceSystemSettings() {
  const find = () =>
    db.query.faceSystemSettings.findFirst({
      where: eq(faceSystemSettings.id, "global"),
    });
  const settings = await find();
  if (settings) return settings;
  await db
    .insert(faceSystemSettings)
    .values({ id: "global" })
    .onConflictDoNothing();
  const created = await find();
  if (!created) throw new Error("Could not create the face settings");
  return created;
}

const findIndex = (eventId: string) =>
  db.query.eventFaceIndexes.findFirst({
    where: eq(eventFaceIndexes.eventId, eventId),
  });

const updateIndex = (eventId: string, values: Partial<FaceIndex>) =>
  db
    .update(eventFaceIndexes)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(eventFaceIndexes.eventId, eventId));

/** Makes an album's face index. One that's turned off stays off without `enable`. */
export async function ensureEventFaceIndex(
  eventId: string,
  { enable = false } = {},
): Promise<FaceIndex> {
  const existing = await findIndex(eventId);
  if (existing && !existing.enabled && !enable) return existing;
  if (existing?.galleryId) {
    if (existing.enabled) return existing;
    await updateIndex(eventId, { enabled: true, status: "queued" });
    return { ...existing, enabled: true };
  }
  const event = await db.query.events.findFirst({
    where: eq(events.id, eventId),
    columns: { name: true },
  });
  if (!event) throw new Error("Event not found");
  const [settings, { galleryId }] = await Promise.all([
    getFaceSystemSettings(),
    vision.createGallery(`event:${eventId}:${event.name}`),
  ]);
  const state = { enabled: true, status: "queued" as const, galleryId };
  const [index] = await db
    .insert(eventFaceIndexes)
    .values({
      eventId,
      ...state,
      algorithm: settings.algorithm,
      maxFaces: settings.maxFaces,
      suggestionThreshold: settings.suggestionThreshold,
      blurThreshold: settings.blurThreshold,
      requestedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: eventFaceIndexes.eventId,
      set: { ...state, updatedAt: new Date() },
    })
    .returning();
  return index;
}

const scansOf = (eventId: string) =>
  inArray(
    mediaFaceScans.mediaId,
    db.select({ id: media.id }).from(media).where(eq(media.eventId, eventId)),
  );

export async function disableEventFaceIndex(eventId: string) {
  const index = await findIndex(eventId);
  // A row has to exist, or the next search turns the album back on.
  const off = {
    enabled: false,
    status: "disabled" as const,
    galleryId: null,
    updatedAt: new Date(),
  };
  await db
    .insert(eventFaceIndexes)
    .values({ eventId, ...off })
    .onConflictDoUpdate({ target: eventFaceIndexes.eventId, set: off });
  await db.delete(mediaFaceScans).where(scansOf(eventId));
  if (index?.galleryId) {
    await vision.deleteGallery(index.galleryId).catch(() => undefined);
  }
}

/** Asks for the faces in a photo. True when there's now a job for it. */
export async function queueFaceScan(mediaId: string) {
  const [settings, item] = await Promise.all([
    getFaceSystemSettings(),
    db.query.media.findFirst({
      where: eq(media.id, mediaId),
      columns: { eventId: true, mimeType: true, s3Key: true },
    }),
  ]);
  if (settings.paused || !item?.mimeType.startsWith("image/")) return false;
  let index = await findIndex(item.eventId);
  if (!index && settings.scanNewUploads) {
    index = await ensureEventFaceIndex(item.eventId);
  }
  if (!index?.enabled) return false;

  const scan = await db.query.mediaFaceScans.findFirst({
    where: eq(mediaFaceScans.mediaId, mediaId),
  });
  const attempt = (scan?.attemptCount ?? 0) + 1;
  if (attempt > MAX_ATTEMPTS) {
    // Or this one photo would keep the whole album from being done.
    await db
      .update(mediaFaceScans)
      .set({ status: "skipped", updatedAt: new Date() })
      .where(eq(mediaFaceScans.mediaId, mediaId));
    await finishIndexIfDone(item.eventId, index.revision);
    return false;
  }
  if (scan?.status === "ready" && scan.eventIndexRevision === index.revision) {
    return false;
  }

  const source = createHash("sha256").update(item.s3Key).digest("hex");
  const { jobId } = await vision.detectFaces(
    `face-${mediaId}-${index.revision}-${attempt}-${source.slice(0, 12)}`,
    {
      image: { s3Key: item.s3Key },
      algorithm: index.algorithm,
      analytics: false,
      maxFaces: index.maxFaces,
      minQuality: index.minQuality ?? undefined,
      includeTemplates: true,
    },
  );
  const queued = {
    status: "queued" as const,
    eventIndexRevision: index.revision,
    algorithm: index.algorithm,
    sourceS3Key: item.s3Key,
    workerJobId: jobId,
    attemptCount: attempt,
    lastError: null,
    startedAt: null,
    completedAt: null,
    updatedAt: new Date(),
  };
  await db
    .insert(mediaFaceScans)
    .values({ mediaId, ...queued })
    .onConflictDoUpdate({ target: mediaFaceScans.mediaId, set: queued });
  await updateIndex(item.eventId, {
    status: "indexing",
    startedAt: new Date(),
  });
  return true;
}

/** Queues photos that were never looked at, or that failed. */
export async function queuePendingScans({
  eventId,
  limit = 500,
  deadline = Number.POSITIVE_INFINITY,
}: {
  eventId?: string;
  limit?: number;
  deadline?: number;
} = {}) {
  const rows = await db
    .select({ id: media.id })
    .from(media)
    .leftJoin(mediaFaceScans, eq(mediaFaceScans.mediaId, media.id))
    .where(
      and(
        isPhoto,
        eventId ? eq(media.eventId, eventId) : undefined,
        or(
          isNull(mediaFaceScans.mediaId),
          inArray(mediaFaceScans.status, ["failed", "cancelled"]),
        ),
      ),
    )
    .limit(limit);
  let queued = 0;
  for (const { id } of rows) {
    if (Date.now() > deadline) break;
    try {
      if (await queueFaceScan(id)) queued++;
    } catch (error) {
      logger.error(`Queueing a face scan for ${id} failed`, error);
    }
  }
  return { queued, found: rows.length };
}

/** Starts over with an empty gallery. Faces can't be taken out of one. */
export async function rebuildEventFaceIndex(eventId: string) {
  const index = await findIndex(eventId);
  if (!index?.enabled) return;
  const revision = index.revision + 1;
  const { galleryId } = await vision.createGallery(
    `event:${eventId}:revision-${revision}`,
  );
  try {
    await db.transaction(async (tx) => {
      await tx.delete(mediaFaceScans).where(scansOf(eventId));
      const swapped = await tx
        .update(eventFaceIndexes)
        .set({
          galleryId,
          revision,
          status: "queued",
          indexedAt: null,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(eventFaceIndexes.eventId, eventId),
            eq(eventFaceIndexes.revision, index.revision),
          ),
        )
        .returning({ id: eventFaceIndexes.eventId });
      if (!swapped.length) throw new Error("Face index changed during rebuild");
    });
  } catch (error) {
    await vision.deleteGallery(galleryId).catch(() => undefined);
    throw error;
  }
  if (index.galleryId) {
    await vision
      .deleteGallery(index.galleryId)
      .catch((error) => logger.error("Deleting a face gallery failed", error));
  }
  await queuePendingScans({ eventId });
}

/** How many of an album's photos have been looked at. */
export async function faceIndexProgress(eventId: string) {
  const scanned = sql`${mediaFaceScans.status} in ('ready', 'skipped')`;
  const [progress] = await db
    .select({
      total: count(),
      indexed: sql<number>`count(*) filter (where ${scanned})`.mapWith(Number),
    })
    .from(media)
    .leftJoin(mediaFaceScans, eq(mediaFaceScans.mediaId, media.id))
    .where(and(eq(media.eventId, eventId), isPhoto));
  return progress;
}

async function finishIndexIfDone(eventId: string, revision: number) {
  const [{ remaining }] = await db
    .select({ remaining: count() })
    .from(media)
    .leftJoin(mediaFaceScans, eq(mediaFaceScans.mediaId, media.id))
    .where(
      and(
        eq(media.eventId, eventId),
        isPhoto,
        sql`(${mediaFaceScans.mediaId} is null
          or ${mediaFaceScans.status} not in ('ready', 'skipped')
          or ${mediaFaceScans.eventIndexRevision} <> ${revision})`,
      ),
    );
  if (remaining > 0) return;
  await updateIndex(eventId, { status: "ready", indexedAt: new Date() });
  await refreshEventSuggestions(eventId);
}

/** Trying these again can't help: it's the photo. */
const isPermanent = (message = "") =>
  /invalid image|empty template|predates version|could not decode|unsupported|corrupt|no image data|invalid enco|too big|exceeds/i.test(
    message,
  );

/** The scan, as long as no newer job took its place. */
const currentScan = (scan: Scan, jobId: string) =>
  and(
    eq(mediaFaceScans.mediaId, scan.mediaId),
    eq(mediaFaceScans.workerJobId, jobId),
    eq(mediaFaceScans.eventIndexRevision, scan.eventIndexRevision),
  );

const updateScan = (scan: Scan, jobId: string, values: Partial<Scan>) =>
  db
    .update(mediaFaceScans)
    .set({ ...values, updatedAt: new Date() })
    .where(currentScan(scan, jobId));

const eventOf = async (mediaId: string) =>
  (
    await db.query.media.findFirst({
      where: eq(media.id, mediaId),
      columns: { eventId: true },
    })
  )?.eventId;

async function saveFaces(scan: Scan, jobId: string, faces: VisionFace[]) {
  const { mediaId } = scan;
  const eventId = await eventOf(mediaId);
  const index = eventId ? await findIndex(eventId) : null;
  if (
    !index?.galleryId ||
    !index.enabled ||
    index.revision !== scan.eventIndexRevision
  ) {
    return false;
  }
  const found = faces
    .filter((face) => face.template && face.detection)
    .map(({ template, detection, quality }, faceIndex) => {
      const width = detection.image_width || 1;
      const height = detection.image_height || 1;
      return {
        template,
        row: {
          id: randomUUID(),
          mediaId,
          faceIndex,
          boxX: Math.max(0, (detection.x - detection.width / 2) / width),
          boxY: Math.max(0, (detection.y - detection.height / 2) / height),
          boxWidth: clamp(detection.width / width, 0, 1),
          boxHeight: clamp(detection.height / height, 0, 1),
          rotation: detection.rotation,
          confidence: detection.confidence,
          quality: Number.isFinite(quality) ? quality : null,
          templateEncrypted: encryptFaceTemplate(template),
        },
      };
    });

  const claimed = await db.transaction(async (tx) => {
    const current = await tx
      .update(mediaFaceScans)
      .set({ status: "processing", lastError: null, updatedAt: new Date() })
      .where(currentScan(scan, jobId))
      .returning({ id: mediaFaceScans.mediaId });
    if (!current.length) return false;
    await tx
      .delete(mediaFaceDetections)
      .where(eq(mediaFaceDetections.mediaId, mediaId));
    if (found.length) {
      await tx.insert(mediaFaceDetections).values(found.map(({ row }) => row));
    }
    return true;
  });
  if (!claimed) return false;

  for (const { row, template } of found) {
    try {
      await vision.enroll(index.galleryId, template, {
        detectionId: row.id,
        mediaId,
      });
    } catch (error) {
      if (error instanceof VisionRequestError && isPermanent(error.reason)) {
        logger.warn(`Skipping a face in ${mediaId} that can't be enrolled`);
        continue;
      }
      await updateScan(scan, jobId, {
        status: "failed",
        lastError: "Could not enroll detected faces",
      });
      throw error;
    }
  }
  await updateScan(scan, jobId, {
    status: "ready",
    completedAt: new Date(),
    lastError: null,
  });
  await finishIndexIfDone(index.eventId, index.revision);
  return true;
}

async function syncJob(scan: Scan, jobId: string) {
  const job = await vision.job(jobId);
  if (job.status === "active") {
    await updateScan(scan, jobId, {
      status: "processing",
      startedAt: new Date(),
    });
  }
  if (job.status === "failed") {
    const permanent = isPermanent(job.error);
    await updateScan(scan, jobId, {
      status:
        job.error === "Cancelled"
          ? "cancelled"
          : permanent
            ? "skipped"
            : "failed",
      lastError: job.error?.slice(0, 500) ?? "Vision job failed",
      completedAt: permanent ? new Date() : null,
    });
    const eventId = permanent && (await eventOf(scan.mediaId));
    if (eventId) await finishIndexIfDone(eventId, scan.eventIndexRevision);
    return "failed";
  }
  if (job.status !== "completed") return "waiting";
  const saved = await saveFaces(scan, jobId, job.result?.faces ?? []);
  await vision.cancelJob(jobId).catch(() => undefined);
  return saved ? "completed" : "waiting";
}

/** Fetches what the vision worker has finished since last time. */
export async function syncFaceJobs(
  limit = 100,
  deadline = Number.POSITIVE_INFINITY,
) {
  const scans = await db.query.mediaFaceScans.findMany({
    where: inArray(mediaFaceScans.status, ["queued", "processing"]),
    limit,
  });
  const summary = { checked: scans.length, completed: 0, failed: 0 };
  for (const scan of scans) {
    if (Date.now() > deadline) break;
    const jobId = scan.workerJobId;
    if (!jobId) continue;
    try {
      const result = await syncJob(scan, jobId);
      if (result !== "waiting") summary[result]++;
    } catch (error) {
      if (error instanceof VisionRequestError && error.workerStatus === 404) {
        await updateScan(scan, jobId, {
          status: "failed",
          lastError: "Vision job expired before synchronization",
        });
        summary.failed++;
      } else logger.error(`Synchronizing face job ${jobId} failed`, error);
    }
  }
  return summary;
}
