import { handleCallback } from "@vercel/queue";
import { eq } from "drizzle-orm";
import { db } from "@/server/db";
import { media } from "@/server/db/schema";
import type { DerivativeJob } from "@/server/jobs/queues";
import { ensureDerivatives } from "@/server/media/derivatives";
import { blurTag } from "@/server/media/keys";

export const maxDuration = 300;

export const POST = handleCallback<DerivativeJob>(
  async ({ mediaId }) => {
    // As it is now. It can be blurred or deleted while this waits, and an
    // unblurred copy must not come back.
    const photo = await db.query.media.findFirst({
      where: eq(media.id, mediaId),
      columns: { s3Key: true, blurStatus: true },
    });
    if (!photo) return;
    await ensureDerivatives(mediaId, blurTag(photo.blurStatus), photo.s3Key);
  },
  { visibilityTimeoutSeconds: 180 },
);
