import { and, eq, sql } from "drizzle-orm";
import { visibleEvent } from "@/features/albums/access";
import type { AlbumDownloadLog } from "@/features/albums/download-log";
import { slugify } from "@/lib/slug";
import { isUuid } from "@/lib/uuid";
import { inBackground } from "@/server/background";
import { db } from "@/server/db";
import { auditLogs } from "@/server/db/schema";
import { ensure, fail } from "@/server/errors";
import { userRoute } from "@/server/http";
import { filesFor } from "@/server/zip/album";
import { workOnZip, zipLink, zipStatus } from "@/server/zip/build";

// Asking how far it is also puts another server to work.
export const maxDuration = 800;

/** How far the zip is. Once it's done, this has the link to it. */
export const GET = userRoute<{ id: string; downloadId: string }>(
  "Downloading an album",
  async ({ params: { id: eventId, downloadId }, viewer }) => {
    ensure(isUuid(downloadId), "Download not found", 404);
    const entry = await db.query.auditLogs.findFirst({
      where: and(
        eq(auditLogs.id, downloadId),
        eq(auditLogs.userId, viewer.id),
        eq(auditLogs.action, "download"),
        eq(auditLogs.resourceId, eventId),
      ),
    });
    const log = entry?.details as AlbumDownloadLog | undefined;
    const status = log?.zip && (await zipStatus(log.zip));
    ensure(entry && log && status, "Download not found", 404);
    // This can change while it's packing.
    const event = await visibleEvent(viewer, eventId);

    const note = (changes: Partial<AlbumDownloadLog>) =>
      db
        .update(auditLogs)
        .set({
          details: sql`${auditLogs.details} || ${JSON.stringify(changes)}::jsonb`,
        })
        .where(eq(auditLogs.id, downloadId));

    if (status.state === "failed") {
      await note({ status: "failed" });
      fail("That didn't work. Try again?", 500);
    }
    if (status.state === "building") {
      if (status.needsWork) {
        inBackground("Packing an album", () => workOnZip(log.zip));
      }
      return { progress: status.progress };
    }
    const { files } = await filesFor({ eventId });
    const name = `${slugify(event.name) || "album"}.zip`;
    const link = await zipLink(log.zip, files, name);
    if (!link) {
      await note({ status: "changed" });
      fail("Some photos just changed. Try again?", 409);
    }
    if (log.status === "started") {
      await note({
        status: "downloading",
        bytes: link.bytes ?? log.bytes,
        startedAfterSeconds: Math.round(
          (Date.now() - entry.createdAt.getTime()) / 1000,
        ),
        ...(link.missing.length ? { missing: link.missing } : {}),
      });
    }
    return { progress: 100, link: link.url };
  },
);
