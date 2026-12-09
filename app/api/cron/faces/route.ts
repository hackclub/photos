import { type NextRequest, NextResponse } from "next/server";
import {
  getFaceSystemSettings,
  queuePendingFaceMedia,
  syncFaceIndexJobs,
} from "@/lib/face-indexing";
import { withJobLease } from "@/lib/jobs/lease";
import { getRedisClient } from "@/lib/rate-limit";

export const maxDuration = 300;
// Leave room to persist state and respond before Vercel stops the function.
const RUN_BUDGET_MS = 200_000;

export async function GET(request: NextRequest) {
  if (
    !process.env.CRON_SECRET ||
    request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`
  ) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  try {
    const run = await withJobLease(
      getRedisClient(),
      "face-indexing",
      280,
      async () => {
        const settings = await getFaceSystemSettings();
        if (settings.paused) return { paused: true };
        const deadline = Date.now() + RUN_BUDGET_MS;
        const synchronized = await syncFaceIndexJobs(250, { deadline });
        const queued = settings.scanNewUploads
          ? await queuePendingFaceMedia({ limit: 250, deadline })
          : { queued: 0, found: 0 };
        return { synchronized, queued };
      },
    );
    if (!run.acquired) {
      return NextResponse.json({ skipped: "already-running" });
    }
    return NextResponse.json(run.value);
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 },
    );
  }
}
