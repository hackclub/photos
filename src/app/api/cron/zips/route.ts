import { type NextRequest, NextResponse } from "next/server";
import { logger } from "@/server/logger";
import { tendZips } from "@/server/zip/build";

export const maxDuration = 800;

export async function GET(request: NextRequest) {
  if (
    !process.env.CRON_SECRET ||
    request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`
  ) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  try {
    return NextResponse.json(await tendZips());
  } catch (error) {
    logger.error({ error }, "could not look after the zips");
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
