import { and, eq, sql } from "drizzle-orm";
import { after, type NextRequest, NextResponse } from "next/server";
import { getSession } from "@/server/auth/session";
import { db } from "@/server/db";
import { auditLogs, events } from "@/server/db/schema";
import { logger } from "@/server/logger";
import { can, getUserContext } from "@/server/auth/policy";
import { slugify } from "@/lib/slug";
import { filesFor } from "@/server/zip/album";
import { workOnZip, zipLink, zipStatus } from "@/server/zip/build";
import type { AlbumDownloadLog } from "@/server/zip/log";

// Asking how far it is also puts another server to work.
export const maxDuration = 800;

const UUID = /^[0-9a-f-]{36}$/i;
const refuse = (error: string, status: number) =>
  NextResponse.json({ error }, { status });

/** How far the zip is. Once it's done, this has the link to it. */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string; downloadId: string }> },
) {
  const { id: eventId, downloadId } = await params;
  if (!UUID.test(eventId) || !UUID.test(downloadId)) {
    return refuse("Download not found", 404);
  }
  try {
    const user = await getUserContext((await getSession())?.id);
    if (!user) return refuse("Unauthorized", 401);
    const [entry, event] = await Promise.all([
      db.query.auditLogs.findFirst({
        where: and(
          eq(auditLogs.id, downloadId),
          eq(auditLogs.userId, user.id),
          eq(auditLogs.action, "download"),
          eq(auditLogs.resourceType, "event"),
          eq(auditLogs.resourceId, eventId),
        ),
      }),
      db.query.events.findFirst({ where: eq(events.id, eventId) }),
    ]);
    const log = entry?.details as AlbumDownloadLog | undefined;
    if (!entry || !event || !log?.zip) return refuse("Download not found", 404);
    // This can change while it's packing.
    if (user.isBanned || !(await can(user, "view", "event", event))) {
      return refuse("Forbidden", 403);
    }
    const note = (changes: Partial<AlbumDownloadLog>) =>
      db
        .update(auditLogs)
        .set({
          details: sql`${auditLogs.details} || ${JSON.stringify(changes)}::jsonb`,
        })
        .where(eq(auditLogs.id, downloadId));

    const status = await zipStatus(log.zip);
    if (!status) return refuse("Download not found", 404);
    if (status.state === "failed") {
      await note({ status: "failed" });
      return refuse("That didn't work. Try again?", 500);
    }
    if (status.state === "building") {
      if (status.needsWork) after(() => workOnZip(log.zip));
      return NextResponse.json({ progress: status.progress });
    }
    const { files } = await filesFor({ eventId });
    const link = await zipLink(
      log.zip,
      files,
      `${slugify(event.name) || "album"}.zip`,
    );
    if (!link) {
      await note({ status: "changed" });
      return refuse("Some photos just changed. Try again?", 409);
    }
    if (log.status === "started") {
      await note({
        status: "downloading",
        bytes: link.bytes ?? log.bytes,
        startedAfterSeconds: Math.round(
          (Date.now() - entry.createdAt.getTime()) / 1000,
        ),
        ...(link.missing.length > 0 ? { missing: link.missing } : {}),
      });
    }
    return NextResponse.json({ progress: 100, link: link.url });
  } catch (error) {
    logger.error({ eventId, downloadId, error }, "album download failed");
    return refuse("That didn't work. Try again?", 500);
  }
}
