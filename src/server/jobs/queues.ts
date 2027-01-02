import { send } from "@vercel/queue";
import { logger } from "@/server/logger";

/** Its route has to be listed in vercel.json, or nothing picks it up. */
const DERIVATIVES = "photo-derivatives";
export type DerivativeJob = { mediaId: string };

/** False when there's no queue, so the caller has to do it. */
export async function enqueueDerivatives(mediaId: string) {
  if (!process.env.VERCEL) return false;
  try {
    const job: DerivativeJob = { mediaId };
    await send(DERIVATIVES, job, { idempotencyKey: `deriv-${mediaId}` });
    return true;
  } catch (error) {
    logger.error({ mediaId, error }, "could not queue derivatives");
    return false;
  }
}
