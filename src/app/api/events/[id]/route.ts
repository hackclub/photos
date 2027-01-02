import { eq } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { getSession } from "@/server/auth/session";
import { db } from "@/server/db";
import { events } from "@/server/db/schema";
import { logger } from "@/server/logger";
import { can, getUserContext } from "@/server/auth/policy";
import { publicEvent } from "@/features/albums/public-data";
export async function GET(
  req: NextRequest,
  {
    params,
  }: {
    params: Promise<{
      id: string;
    }>;
  },
) {
  try {
    const session = await getSession();
    const user = await getUserContext(session?.id);
    const { id: slug } = await params;
    const event = await db.query.events.findFirst({
      where: eq(events.slug, slug),
    });
    if (!event) {
      return NextResponse.json({ error: "Event not found" }, { status: 404 });
    }
    if (!(await can(user, "view", "event", event))) {
      if (!user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const canManage = await can(user, "manage", "event", event);
    if (canManage) {
      return NextResponse.json({ event });
    }
    const { bannerS3Key: _bannerS3Key, ...safeEvent } = publicEvent(event);
    return NextResponse.json({ event: safeEvent });
  } catch (error) {
    logger.error("Get event error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
