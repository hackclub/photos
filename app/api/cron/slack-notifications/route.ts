import { NextResponse } from "next/server";
import { withJobLease } from "@/lib/jobs/lease";
import { getRedisClient } from "@/lib/rate-limit";
import { flushSlackNotificationBatches } from "@/lib/slack-notifications";

export const maxDuration = 60;

export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  if (
    !process.env.CRON_SECRET ||
    authHeader !== `Bearer ${process.env.CRON_SECRET}`
  ) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  try {
    // A duplicate delivery must not post the same batch twice.
    const run = await withJobLease(
      getRedisClient(),
      "slack-notifications",
      55,
      () => flushSlackNotificationBatches(),
    );
    if (!run.acquired) {
      return NextResponse.json({ success: true, skipped: "already-running" });
    }
    return NextResponse.json({ success: true, ...run.value });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 },
    );
  }
}
