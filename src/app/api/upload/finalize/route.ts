import { eq } from "drizzle-orm";
import { z } from "zod";
import {
  discardUpload,
  processUpload,
  saveUpload,
} from "@/features/uploads/store";
import { toClientMedia } from "@/lib/client-media";
import { mediaFileProblem } from "@/lib/media-files";
import { canUploadToEvent } from "@/server/auth/permissions";
import { db } from "@/server/db";
import { events, media } from "@/server/db/schema";
import { AppError, ensure } from "@/server/errors";
import { noStore, userRoute } from "@/server/http";
import { MAX_BUFFERED_BYTES, withFinalizeSlot } from "@/server/media/images";
import { mediaIdFromKey, posterKey } from "@/server/media/keys";
import { remainingStorage } from "@/server/media/quota";
import { getObject, headObject, readBody } from "@/server/media/storage";

// A route and not a server action: those run one at a time per browser.
export const maxDuration = 300;

const body = z.object({
  mediaId: z.guid(),
  eventId: z.guid(),
  key: z.string(),
  filename: z.string().min(1).max(500),
  mimeType: z.string().max(100),
  exif: z.record(z.string(), z.unknown()).nullish(),
});

/** The file is in storage. Checks it, and makes it a photo in the album. */
export const POST = userRoute("Finalizing an upload", async (input) => {
  const { request, viewer } = input;
  const parsed = body.safeParse(await request.json().catch(() => null));
  ensure(parsed.success, "Invalid request");
  const { mediaId, eventId, key, filename, mimeType, exif } = parsed.data;
  ensure(mediaIdFromKey(key) === mediaId, "Invalid upload key");

  const [album, existing] = await Promise.all([
    db.query.events.findFirst({ where: eq(events.id, eventId) }),
    db.query.media.findFirst({ where: eq(media.id, mediaId) }),
  ]);
  ensure(album, "Album not found", 404);
  ensure(await canUploadToEvent(viewer, album), "Forbidden", 403);

  const respond = (row: typeof media.$inferSelect) =>
    Response.json(
      {
        item: toClientMedia({
          ...row,
          event: album,
          uploadedBy: { ...viewer, preferredName: viewer.name },
          canDelete: true,
        }),
      },
      { headers: noStore },
    );
  // Trying twice, or pressing twice, doesn't make two photos.
  if (existing) {
    ensure(
      existing.eventId === eventId && existing.uploadedById === viewer.id,
      "Invalid upload",
      403,
    );
    return respond(existing);
  }

  const row = await withFinalizeSlot(async () => {
    const stored = await headObject(key);
    ensure(stored, "Upload verification failed: File not found in storage");
    const { size } = stored;
    try {
      // The browser said what it is and how big, before uploading anything.
      const problem = mediaFileProblem({
        name: filename,
        type: mimeType,
        size,
      });
      ensure(!problem, problem ?? "");
      ensure(
        size <= (await remainingStorage(viewer.id)),
        "Storage limit exceeded",
      );
      const isImage = mimeType.startsWith("image/");
      const image = isImage
        ? await processUpload(
            mediaId,
            await readBody((await getObject(key)).Body, MAX_BUFFERED_BYTES),
          )
        : undefined;
      const poster = posterKey(mediaId);
      return await saveUpload({
        id: mediaId,
        album,
        uploadedById: viewer.id,
        actorId: viewer.id,
        key,
        filename,
        mimeType,
        fileSize: size,
        image,
        clientExif: exif,
        posterKey: !isImage && (await headObject(poster)) ? poster : null,
      });
    } catch (error) {
      // Anything else may work the next time, and then the file is needed.
      if (error instanceof AppError) await discardUpload(mediaId, key);
      throw error;
    }
  });
  return respond(row);
});
