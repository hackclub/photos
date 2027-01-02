"use server";

import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { forEachLimit } from "@/lib/concurrency";
import { isHeicData, isSupportedImage } from "@/lib/media-files";
import { adminAction, id, ids, userAction } from "@/server/action";
import { auditLog } from "@/server/audit";
import { canViewEvent, eventAccess } from "@/server/auth/permissions";
import type { Viewer } from "@/server/auth/viewer";
import { inBackground } from "@/server/background";
import { db } from "@/server/db";
import {
  blurRequests,
  faceBlurSubscriptions,
  media,
  mediaFaceDetections,
} from "@/server/db/schema";
import { ensure, isDuplicate } from "@/server/errors";
import { faceRegion } from "@/server/faces/automatic-blur";
import { rebuildEventFaceIndex } from "@/server/faces/indexing";
import {
  ensureBlurQuality,
  findFaceScan,
  searchAlbum,
} from "@/server/faces/matching";
import { type BlurredImage, renderBlurredPhoto } from "@/server/media/blur";
import {
  applyBlurredCopy,
  replaceSizes,
  storeBlurredCopy,
} from "@/server/media/blur-store";
import { refreshPages } from "@/server/revalidate";

const MAX_PREVIEW_BYTES = 2 * 1024 * 1024;

const region = z
  .object({
    x: z.number(),
    y: z.number(),
    width: z.number(),
    height: z.number(),
  })
  // Drawn from right to left, a box has a negative width.
  .transform(({ x, y, width, height }) => {
    const left = Math.max(0, Math.min(x, x + width));
    const top = Math.max(0, Math.min(y, y + height));
    return {
      x: left,
      y: top,
      width: Math.max(0, Math.min(1, Math.max(x, x + width)) - left),
      height: Math.max(0, Math.min(1, Math.max(y, y + height)) - top),
    };
  });

const regions = z
  .array(region)
  .max(100, "Too many blur regions")
  .refine(
    (boxes) => boxes.reduce((sum, box) => sum + box.width * box.height, 0) <= 2,
    "Blur regions cover too much image area",
  );

const preview = z.string().max(MAX_PREVIEW_BYTES * 1.4, "Preview too large");

/** A photo somebody blurred in their browser. */
function readPreview(dataUrl: string): BlurredImage {
  const [, mimeType, data] =
    /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(dataUrl) ?? [];
  ensure(data, "Invalid preview image");
  const buffer = Buffer.from(data, "base64");
  ensure(buffer.length <= MAX_PREVIEW_BYTES, "Preview too large");
  ensure(!isHeicData(buffer), "Unsupported image format");
  return { buffer, mimeType };
}

type Request = Pick<typeof blurRequests.$inferInsert, "mediaId"> & {
  regions: z.output<typeof regions>;
  previewDataUrl?: string;
  face?: { scanId: string; detectionId: string };
};

async function submit(viewer: Viewer, requests: Request[]) {
  const photos = await db.query.media.findMany({
    where: inArray(
      media.id,
      requests.map((request) => request.mediaId),
    ),
    columns: { id: true, s3Key: true, mimeType: true },
    with: { event: { columns: eventAccess } },
  });
  const byId = new Map(photos.map((photo) => [photo.id, photo]));
  for (const { mediaId } of requests) {
    const photo = byId.get(mediaId);
    ensure(photo, "Media not found");
    ensure(await canViewEvent(viewer, photo.event), "Forbidden");
    ensure(
      photo.mimeType.startsWith("image/"),
      "Blur requests only support photos",
    );
    ensure(isSupportedImage(photo.mimeType), "Unsupported image format");
  }
  // A few at once: quicker than one by one, without running out of memory.
  await forEachLimit(requests, 3, async (request) => {
    const photo = byId.get(request.mediaId);
    if (!photo) return;
    const requestId = randomUUID();
    const image = request.previewDataUrl
      ? readPreview(request.previewDataUrl)
      : await renderBlurredPhoto(
          photo.s3Key,
          request.regions,
          photo.mimeType,
          12,
        );
    const keys = await storeBlurredCopy(photo.id, requestId, image);
    try {
      await db.insert(blurRequests).values({
        id: requestId,
        mediaId: photo.id,
        requesterId: viewer.id,
        source: request.face ? "face" : "manual",
        faceScanId: request.face?.scanId,
        faceDetectionId: request.face?.detectionId,
        regions: request.regions,
        ...keys,
      });
    } catch (error) {
      ensure(!isDuplicate(error), "These photos already have blur requests");
      throw error;
    }
    await auditLog(viewer.id, "create", "blur_request", requestId, {
      mediaId: photo.id,
    });
  });
  refreshPages();
}

export const requestBlur = userAction(
  "Failed to submit blur requests",
  [
    z
      .array(
        z.object({ mediaId: id, regions, previewDataUrl: preview.optional() }),
      )
      .min(1, "No blur requests selected")
      .max(200, "Too many blur requests"),
  ],
  submit,
);

/** Blurs someone's own face, now and in every photo that's added later. */
export const requestFaceBlur = userAction(
  "Failed to submit blur requests",
  [id, id, ids(200).min(1)],
  async (viewer, eventId, scanId, detectionIds) => {
    const scan = await findFaceScan(viewer.id, scanId);
    ensure(scan, "Face scan not found");
    ensureBlurQuality(scan);
    // The browser says which faces. Search again, or it could be anyone's.
    const matches = new Set(
      (await searchAlbum(scan, eventId, "blur")).map((m) => m.detectionId),
    );
    ensure(
      detectionIds.every((detectionId) => matches.has(detectionId)),
      "Some face matches are no longer valid",
    );
    const faces = await db.query.mediaFaceDetections.findMany({
      where: inArray(mediaFaceDetections.id, detectionIds),
      columns: {
        id: true,
        mediaId: true,
        boxX: true,
        boxY: true,
        boxWidth: true,
        boxHeight: true,
      },
    });
    const asked = await db.query.blurRequests.findMany({
      where: and(
        eq(blurRequests.requesterId, viewer.id),
        inArray(
          blurRequests.mediaId,
          faces.map((face) => face.mediaId),
        ),
        inArray(blurRequests.status, ["pending", "approved"]),
      ),
      columns: { mediaId: true },
    });
    const askedIds = new Set(asked.map((row) => row.mediaId));
    const fresh = faces.filter((face) => !askedIds.has(face.mediaId));
    ensure(fresh.length, "These photos already have blur requests");
    const byPhoto = Map.groupBy(fresh, (face) => face.mediaId);
    await submit(
      viewer,
      [...byPhoto].map(([mediaId, found]) => ({
        mediaId,
        regions: found.map(faceRegion),
        face: { scanId, detectionId: found[0].id },
      })),
    );
    await db
      .insert(faceBlurSubscriptions)
      .values({ eventId, userId: viewer.id, faceScanId: scanId })
      .onConflictDoUpdate({
        target: [faceBlurSubscriptions.eventId, faceBlurSubscriptions.userId],
        set: { faceScanId: scanId, active: true, updatedAt: new Date() },
      });
    await auditLog(viewer.id, "create", "face_blur_subscription", eventId, {
      matches: fresh.length,
    });
  },
);

async function findPending(requestId: string) {
  const request = await db.query.blurRequests.findFirst({
    where: eq(blurRequests.id, requestId),
    with: { media: true },
  });
  ensure(request, "Request not found");
  ensure(request.status === "pending", "This request was already resolved");
  return request;
}

const closePending = (
  tx: Pick<typeof db, "update">,
  requestId: string,
  values: Partial<typeof blurRequests.$inferInsert>,
) =>
  tx
    .update(blurRequests)
    .set({ ...values, resolvedAt: new Date(), updatedAt: new Date() })
    .where(
      and(eq(blurRequests.id, requestId), eq(blurRequests.status, "pending")),
    )
    .returning({ id: blurRequests.id });

export const rejectBlur = adminAction(
  "Failed to reject the request",
  [id],
  async (viewer, requestId) => {
    const closed = await closePending(db, requestId, {
      status: "rejected",
      resolvedById: viewer.id,
    });
    ensure(closed.length, "This request was already resolved");
    await auditLog(viewer.id, "update", "blur_request", requestId, {
      status: "rejected",
    });
    refreshPages();
  },
);

/** As it was asked for, or the way an admin changed it. */
export const approveBlur = adminAction(
  "Failed to approve the request",
  [
    id,
    z
      .object({
        previewDataUrl: preview.optional(),
        regions: regions.optional(),
        intensity: z.number().min(1).max(50).default(12),
      })
      .default({ intensity: 12 }),
  ],
  async (viewer, requestId, edited) => {
    const request = await findPending(requestId);
    const photo = request.media;
    const boxes = edited.regions ?? request.regions;
    const image = edited.previewDataUrl
      ? readPreview(edited.previewDataUrl)
      : await renderBlurredPhoto(
          photo.s3Key,
          boxes,
          photo.mimeType,
          edited.intensity,
        );
    const keys = await storeBlurredCopy(
      photo.id,
      `${requestId}-approved`,
      image,
    );
    await db.transaction(async (tx) => {
      const closed = await closePending(tx, requestId, {
        status: "approved",
        resolvedById: viewer.id,
        regions: boxes,
        ...keys,
      });
      ensure(closed.length, "This request was already resolved");
      await applyBlurredCopy(tx, photo, keys);
    });
    await replaceSizes(photo.id, image.buffer);
    await auditLog(viewer.id, "update", "blur_request", requestId, {
      status: "approved",
    });
    inBackground("Rebuilding faces after a blur", () =>
      rebuildEventFaceIndex(photo.eventId),
    );
    refreshPages();
  },
);
