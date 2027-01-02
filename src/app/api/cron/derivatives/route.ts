import { type NextRequest, NextResponse } from "next/server";
import { withJobLease } from "@/server/jobs/lease";
import { pruneExpired } from "@/server/jobs/prune";
import { logger } from "@/server/logger";
import { warmDerivatives } from "@/server/media/warmup";

export const maxDuration = 300;
const RUN_BUDGET_MS = 200_000;

export async function GET(request: NextRequest) {
  if (
    !process.env.CRON_SECRET ||
    request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`
  ) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  // Old rate limits and upload sessions go here, because this runs often.
  await pruneExpired().catch((error) =>
    logger.error({ error }, "could not remove expired rows"),
  );
  try {
    const run = await withJobLease("derivative-warmup", 280, () =>
      warmDerivatives({
        limit: 60,
        deadline: Date.now() + RUN_BUDGET_MS,
      }),
    );
    if (!run.acquired) {
      return NextResponse.json({ skipped: "already-running" });
    }
    return NextResponse.json(run.value);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 },
    );
  }
}
