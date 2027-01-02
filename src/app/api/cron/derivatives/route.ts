import { cronRoute } from "@/server/http";
import { pruneExpired } from "@/server/jobs/prune";
import { warmDerivatives } from "@/server/media/warmup";

export const maxDuration = 300;

export const GET = cronRoute("derivative-warmup", 280, async () => {
  // Old rate limits and upload sessions go here, because this runs often.
  await pruneExpired();
  return warmDerivatives(60, Date.now() + 200_000);
});
