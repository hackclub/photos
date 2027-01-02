import { send } from "@vercel/queue";
import { logger } from "@/server/logger";

/** Each topic needs its route listed in vercel.json, or nothing picks it up. */
export const QUEUE_TOPICS = {
  derivatives: "photo-derivatives",
} as const;

export type DerivativeJobPayload = {
  mediaId: string;
};

export async function enqueueDerivatives(
  payload: DerivativeJobPayload,
): Promise<boolean> {
  if (!process.env.VERCEL) return false;
  try {
    await send(QUEUE_TOPICS.derivatives, payload, {
      idempotencyKey: `deriv-${payload.mediaId}`,
    });
    return true;
  } catch (error) {
    logger.error(
      { mediaId: payload.mediaId, error },
      "Failed to enqueue derivative job",
    );
    return false;
  }
}
