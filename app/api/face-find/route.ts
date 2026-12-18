import { randomUUID } from "node:crypto";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { auditLog } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { eventFaceIndexes, events, media } from "@/lib/db/schema";
import { logger } from "@/lib/logger";
import { deleteFromS3, S3_BUCKET_NAME, s3Client } from "@/lib/media/s3";
import { getMediaThumbnailUrl } from "@/lib/media/urls";
import {
  isUnsupportedImageBuffer,
  validateMediaFile,
} from "@/lib/media/validation";
import { getUserContext } from "@/lib/policy";
import { canUsePrivateFaceFind } from "@/lib/private-face-find";
import { rateLimit } from "@/lib/rate-limit";
import {
  createFaceDetectionJob,
  getVisionJob,
  searchVisionGallery,
  type VisionFace,
} from "@/lib/vision-client";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_FILES = 5;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const CONCURRENCY = 6;
const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "image/tiff": "tiff",
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function faceScore(face: VisionFace) {
  const { width, height, confidence } = face.detection;
  return (
    Math.max(0, width) *
    Math.max(0, height) *
    (confidence ?? 1) *
    (face.quality ?? 1)
  );
}

async function bestTemplate(file: File, failures: string[]) {
  const validation = validateMediaFile(file);
  if (!validation.valid || !validation.isImage) {
    failures.push(
      `${file.name || "Photo"}: ${validation.valid ? "choose images only" : validation.error}`,
    );
    return null;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    failures.push(`${file.name}: image is larger than 20MB`);
    return null;
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.length === 0 || isUnsupportedImageBuffer(bytes)) {
    failures.push(`${file.name}: convert this photo to JPEG first`);
    return null;
  }

  const contentType =
    file.type.split(";")[0]?.trim().toLowerCase() || "image/jpeg";
  const key = `private-face-find/${randomUUID()}/source.${EXTENSIONS[contentType] ?? "jpg"}`;
  try {
    await s3Client.send(
      new PutObjectCommand({
        Bucket: S3_BUCKET_NAME,
        Key: key,
        Body: bytes,
        ContentLength: bytes.length,
        ContentType: contentType,
        CacheControl: "no-store",
      }),
    );
    const { jobId } = await createFaceDetectionJob({
      jobId: `face-find-${randomUUID()}`,
      s3Key: key,
      algorithm: "accurate",
      maxFaces: 20,
      minQuality: null,
    });

    const deadline = Date.now() + 30_000;
    for (;;) {
      const job = await getVisionJob(jobId);
      if (job.status === "completed") {
        const face = (job.result?.faces ?? []).sort(
          (a, b) => faceScore(b) - faceScore(a),
        )[0];
        if (!face) {
          failures.push(`${file.name}: no clear face found`);
          return null;
        }
        return face.template;
      }
      if (job.status === "failed") {
        failures.push(`${file.name}: couldn't read that photo`);
        return null;
      }
      if (Date.now() >= deadline) {
        failures.push(`${file.name}: face scan timed out`);
        return null;
      }
      await wait(750);
    }
  } catch (error) {
    logger.warn("Private face find could not read an uploaded photo", error);
    failures.push(`${file.name}: couldn't read that photo`);
    return null;
  } finally {
    await deleteFromS3(key).catch(() => undefined);
  }
}

export async function POST(request: Request) {
  const session = await getSession();
  const user = await getUserContext(session?.id);
  if (!session?.id || !user || !canUsePrivateFaceFind(user)) {
    return NextResponse.json(
      { error: "Not found" },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const limited = await rateLimit(`face_find:${user.id}`, {
    limit: 10,
    window: 10 * 60,
    failOpen: process.env.NODE_ENV !== "production",
  });
  if (!limited.success) {
    return NextResponse.json(
      { error: "Try again in a moment" },
      { status: limited.backendAvailable ? 429 : 503 },
    );
  }

  const form = await request.formData().catch(() => null);
  const files = (form?.getAll("images") ?? []).filter(
    (value): value is File => value instanceof File && value.size > 0,
  );
  if (files.length === 0) {
    return NextResponse.json(
      { error: "Choose at least one photo" },
      { status: 400 },
    );
  }
  if (files.length > MAX_FILES) {
    return NextResponse.json(
      { error: `Choose up to ${MAX_FILES} photos at a time` },
      { status: 400 },
    );
  }

  const failures: string[] = [];
  const templates: string[] = [];
  for (const file of files) {
    const template = await bestTemplate(file, failures);
    if (template) templates.push(template);
  }
  if (templates.length === 0) {
    return NextResponse.json(
      { error: "No clear face found in those photos", failures },
      { status: 422, headers: { "Cache-Control": "no-store" } },
    );
  }

  const indexed = await db
    .select({
      eventId: events.id,
      galleryId: eventFaceIndexes.galleryId,
      threshold: eventFaceIndexes.suggestionThreshold,
    })
    .from(eventFaceIndexes)
    .innerJoin(events, eq(events.id, eventFaceIndexes.eventId))
    .where(
      and(
        eq(eventFaceIndexes.enabled, true),
        isNotNull(eventFaceIndexes.galleryId),
      ),
    );
  const galleries = indexed.flatMap((row) =>
    row.galleryId
      ? [
          {
            eventId: row.eventId,
            galleryId: row.galleryId,
            threshold: row.threshold,
          },
        ]
      : [],
  );

  const found: { mediaId: string; eventId: string; similarity: number }[] = [];
  const tasks = galleries.flatMap((gallery) =>
    templates.map((template) => ({ ...gallery, template })),
  );
  let cursor = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (cursor < tasks.length) {
        const task = tasks[cursor++];
        try {
          const result = await searchVisionGallery(
            task.galleryId,
            task.template,
            {
              minSimilarity: task.threshold,
              maxResults: 5000,
            },
          );
          for (const candidate of result.candidates) {
            const mediaId = candidate.metadata?.mediaId;
            if (mediaId) {
              found.push({
                mediaId,
                eventId: task.eventId,
                similarity: candidate.similarity,
              });
            }
          }
        } catch (error) {
          logger.warn("Private face find skipped an album", error);
        }
      }
    }),
  );

  const best = new Map<string, (typeof found)[number]>();
  for (const match of found) {
    const current = best.get(match.mediaId);
    if (!current || match.similarity > current.similarity)
      best.set(match.mediaId, match);
  }

  const mediaById = new Map<
    string,
    {
      id: string;
      eventId: string;
      filename: string;
      mimeType: string;
      blurStatus: string | null;
      eventName: string;
      slug: string;
    }
  >();
  const ids = [...best.keys()];
  for (let i = 0; i < ids.length; i += 1000) {
    const rows = await db
      .select({
        id: media.id,
        eventId: media.eventId,
        filename: media.filename,
        mimeType: media.mimeType,
        blurStatus: media.blurStatus,
        eventName: events.name,
        slug: events.slug,
      })
      .from(media)
      .innerJoin(events, eq(events.id, media.eventId))
      .where(inArray(media.id, ids.slice(i, i + 1000)));
    for (const row of rows) mediaById.set(row.id, row);
  }

  const photos = [...best.values()]
    .flatMap((match) => {
      const row = mediaById.get(match.mediaId);
      if (
        !row ||
        row.eventId !== match.eventId ||
        !row.mimeType.startsWith("image/")
      )
        return [];
      return [
        {
          id: row.id,
          slug: row.slug,
          eventName: row.eventName,
          filename: row.filename,
          similarity: match.similarity,
          thumbnailUrl: getMediaThumbnailUrl(
            row.id,
            "sm",
            null,
            row.blurStatus ?? "none",
          ),
        },
      ];
    })
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, 500);

  await auditLog(user.id, "view", "face_find", null, {
    images: files.length,
    templates: templates.length,
    albums: galleries.length,
    matches: photos.length,
  });

  return NextResponse.json(
    { photos, failures, scannedAlbums: galleries.length },
    { headers: { "Cache-Control": "no-store" } },
  );
}
