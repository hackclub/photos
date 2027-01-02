import { visibleEvent } from "@/features/albums/access";
import type { AlbumDownloadLog } from "@/features/albums/download-log";
import { auditLog } from "@/server/audit";
import { inBackground } from "@/server/background";
import { ensure } from "@/server/errors";
import { userRoute } from "@/server/http";
import { enforceRateLimit } from "@/server/rate-limit";
import { filesFor } from "@/server/zip/album";
import { startZip, workOnZip } from "@/server/zip/build";

// The zip gets made after the answer is sent.
export const maxDuration = 800;

/** Starts packing an album. Then ask [downloadId] how far it is. */
export const POST = userRoute<{ id: string }>(
  "Starting an album download",
  async ({ params: { id: eventId }, viewer }) => {
    const event = await visibleEvent(viewer, eventId);
    await enforceRateLimit(`album-download:${viewer.id}`, {
      limit: 10,
      window: 3600,
      message: (minutes) =>
        `That's a lot of albums. Try again in ${minutes} min.`,
    });
    const { files, bytes } = await filesFor({ eventId });
    ensure(files.length, "There's nothing in here yet.", 404);
    const zip = await startZip({ scope: `album:${eventId}`, files, eventId });
    const details: AlbumDownloadLog = {
      album: event.name,
      files: files.length,
      bytes,
      zip,
      status: "started",
    };
    const downloadId = await auditLog(
      viewer.id,
      "download",
      "event",
      eventId,
      details,
    );
    // Not in the log, no download.
    ensure(downloadId, "That didn't work. Try again?", 503);
    inBackground("Packing an album", () => workOnZip(zip));
    return { url: `/api/events/${eventId}/download/${downloadId}` };
  },
);
