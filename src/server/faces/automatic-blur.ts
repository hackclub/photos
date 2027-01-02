import { randomUUID } from "node:crypto";
import { and, eq, gt, inArray, notExists, sql } from "drizzle-orm";
import { auditLog } from "@/server/audit";
import { db } from "@/server/db";
import {
  blurRequests,
  type faceScans,
  media,
  mediaFaceDetections,
} from "@/server/db/schema";
import { logger } from "@/server/logger";
import { type BlurRegion, renderBlurredPhoto } from "@/server/media/blur";
import {
  applyBlurredCopy,
  replaceSizes,
  storeBlurredCopy,
} from "@/server/media/blur-store";
import type { FaceMatch } from "./matching";

/** The face plus hair and chin. Small faces get more, they're less exact. */
export function faceRegion(
  face: Pick<
    typeof mediaFaceDetections.$inferSelect,
    "boxX" | "boxY" | "boxWidth" | "boxHeight"
  >,
): BlurRegion {
  const margin = face.boxWidth < 0.08 ? 0.38 : 0.24;
  const x = Math.max(0, face.boxX - face.boxWidth * margin);
  const y = Math.max(0, face.boxY - face.boxHeight * (margin + 0.12));
  const right = Math.min(1, face.boxX + face.boxWidth * (1 + margin));
  const bottom = Math.min(1, face.boxY + face.boxHeight * (1.08 + margin));
  return { x, y, width: right - x, height: bottom - y };
}

/** For people who asked to be blurred in an album: does its new photos too. */
export async function blurNewMatches(
  scan: Pick<typeof faceScans.$inferSelect, "id" | "userId">,
  matches: FaceMatch[],
  since: Date,
) {
  if (matches.length === 0) return;
  const { userId } = scan;
  const rows = await db
    .select({ face: mediaFaceDetections, photo: media })
    .from(mediaFaceDetections)
    .innerJoin(media, eq(media.id, mediaFaceDetections.mediaId))
    .where(
      and(
        inArray(
          mediaFaceDetections.id,
          matches.map((match) => match.detectionId),
        ),
        gt(media.uploadedAt, since),
        notExists(
          db
            .select({ one: sql`1` })
            .from(blurRequests)
            .where(
              and(
                eq(blurRequests.mediaId, media.id),
                eq(blurRequests.requesterId, userId),
              ),
            ),
        ),
      ),
    );
  // One blur per photo: the second one would no longer match its file.
  const byPhoto = new Map(rows.map((row) => [row.photo.id, row]));
  for (const { face, photo } of byPhoto.values()) {
    const id = randomUUID();
    const regions = [faceRegion(face)];
    try {
      const image = await renderBlurredPhoto(
        photo.s3Key,
        regions,
        photo.mimeType,
      );
      const keys = await storeBlurredCopy(photo.id, `${id}-automatic`, image);
      await db.transaction(async (tx) => {
        await tx.insert(blurRequests).values({
          id,
          mediaId: photo.id,
          requesterId: userId,
          status: "approved",
          source: "automatic_face",
          faceScanId: scan.id,
          faceDetectionId: face.id,
          regions,
          ...keys,
          resolvedAt: new Date(),
          resolvedById: userId,
        });
        await applyBlurredCopy(tx, photo, keys);
      });
      await replaceSizes(photo.id, image.buffer);
      await auditLog(userId, "update", "blur_request", id, {
        status: "approved",
        source: "automatic_face",
      });
    } catch (error) {
      logger.error(`Automatically blurring ${photo.id} failed`, error);
    }
  }
}
