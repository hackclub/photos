import { handleCallback } from "@vercel/queue";
import { eq } from "drizzle-orm";
import { db } from "@/server/db";
import { media } from "@/server/db/schema";
import type { DerivativeJobPayload } from "@/server/jobs/queues";
import { logger } from "@/server/logger";
import { derivativeKey, ensureDerivative } from "@/server/media/derivatives";
import { getDerivativeSourceTag } from "@/server/media/thumbnail";

export const maxDuration = 300;

export const POST = handleCallback<DerivativeJobPayload>(
  async ({ mediaId }) => {
    // The photo as it is now. It can be blurred or deleted while this waits,
    // and an unblurred copy must not come back.
    const photo = await db.query.media.findFirst({
      where: eq(media.id, mediaId),
      columns: { s3Key: true, blurStatus: true, thumbnailS3Key: true },
      extras: (row, { sql }) => ({
        gridDerivativesKey: sql<
          string | null
        >`${row.metadata}->>'gridDerivativesKey'`.as("grid_derivatives_key"),
      }),
    });
    if (!photo) return;
    const tag = getDerivativeSourceTag(photo.blurStatus);
    const mediumKey = derivativeKey(mediaId, tag, "t");
    if (
      photo.thumbnailS3Key === mediumKey &&
      photo.gridDerivativesKey === mediumKey
    ) {
      // Upload finalization already wrote both grid sizes for this blur state.
      await ensureDerivative({
        mediaId,
        sourceKey: photo.s3Key,
        tag,
        kind: "d",
      });
      return;
    }
    // The 720px size first; the 320px one is made from it.
    const tKey = await ensureDerivative({
      mediaId,
      sourceKey: photo.s3Key,
      tag,
      kind: "t",
    });
    await Promise.all([
      ensureDerivative({ mediaId, sourceKey: tKey, tag, kind: "s" }),
      ensureDerivative({ mediaId, sourceKey: photo.s3Key, tag, kind: "d" }),
    ]);
    logger.info({ mediaId, tag }, "photo derivatives generated via queue");
  },
  {
    visibilityTimeoutSeconds: 180,
  },
);
