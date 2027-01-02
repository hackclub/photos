import { eq } from "drizzle-orm";
import { after, type NextRequest, NextResponse } from "next/server";
import { auditLog } from "@/server/audit";
import { can, getUserContext } from "@/server/auth/policy";
import { getSession } from "@/server/auth/session";
import { db } from "@/server/db";
import { events } from "@/server/db/schema";
import { logger } from "@/server/logger";
import { rateLimit } from "@/server/rate-limit";
import { filesFor } from "@/server/zip/album";
import { startZip, workOnZip } from "@/server/zip/build";
import type { AlbumDownloadLog } from "@/server/zip/log";

// The zip gets made after the answer is sent.
export const maxDuration = 800;

const refuse = (error: string, status: number) =>
  NextResponse.json({ error }, { status });

/**
 * Starts an album download: checks that you may, writes it in the audit log, and
 * gets the zip going. Then ask [downloadId] how far it is.
 */
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: eventId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(eventId)) return refuse("Album not found", 404);
  try {
    const user = await getUserContext((await getSession())?.id);
    if (!user) return refuse("Unauthorized", 401);
    const event = await db.query.events.findFirst({
      where: eq(events.id, eventId),
    });
    if (!event) return refuse("Album not found", 404);
    if (user.isBanned || !(await can(user, "view", "event", event))) {
      return refuse("Forbidden", 403);
    }
    const limit = await rateLimit(`album-download:${user.id}`, {
      limit: 10,
      window: 3600,
      failOpen: false,
    });
    if (!limit.success) {
      const minutes = Math.ceil((limit.resetAt - Date.now()) / 60_000);
      return limit.backendAvailable
        ? refuse(`That's a lot of albums. Try again in ${minutes} min.`, 429)
        : refuse("That didn't work. Try again?", 503);
    }

    const { files, bytes } = await filesFor({ eventId });
    if (files.length === 0) return refuse("There's nothing in here yet.", 404);
    const zip = await startZip({ scope: `album:${eventId}`, files, eventId });
    const details: AlbumDownloadLog = {
      album: event.name,
      files: files.length,
      bytes,
      zip,
      status: "started",
    };
    const downloadId = await auditLog(
      user.id,
      "download",
      "event",
      eventId,
      details,
    );
    // Not in the log, no download.
    if (!downloadId) return refuse("That didn't work. Try again?", 503);
    after(() => workOnZip(zip));
    return NextResponse.json({
      url: `/api/events/${eventId}/download/${downloadId}`,
    });
  } catch (error) {
    logger.error({ eventId, error }, "could not start an album download");
    return refuse("That didn't work. Try again?", 500);
  }
}
