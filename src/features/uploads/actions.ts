"use server";

import { randomUUID } from "node:crypto";
import { and, eq, gt, inArray } from "drizzle-orm";
import { z } from "zod";
import { mediaFileProblem } from "@/lib/media-files";
import { id, userAction } from "@/server/action";
import { canUploadToEvent } from "@/server/auth/permissions";
import type { Viewer } from "@/server/auth/viewer";
import { db } from "@/server/db";
import { events, media, multipartUploadSessions } from "@/server/db/schema";
import { ensure } from "@/server/errors";
import { originalKey, posterKey } from "@/server/media/keys";
import { remainingStorage } from "@/server/media/quota";
import {
  abortMultipartUpload,
  completeMultipartUpload,
  createMultipartUpload,
  headObject,
  signPart,
  signUpload,
} from "@/server/media/storage";

const SESSION_MS = 6 * 60 * 60 * 1000;

const fileInfo = z.object({
  name: z.string().min(1).max(500),
  type: z.string().max(100),
  size: z.number().int().positive(),
});

async function ensureMayUpload(viewer: Viewer, eventId: string) {
  const event = await db.query.events.findFirst({
    where: eq(events.id, eventId),
    columns: { id: true, seriesId: true },
  });
  ensure(event, "Album not found");
  ensure(
    await canUploadToEvent(viewer, event),
    "Forbidden: You must be a participant or admin to upload",
  );
}

/** Where to put a file. Big ones go up in parts, straight to storage. */
export const startUpload = userAction(
  "Failed to start the upload",
  [id, fileInfo, z.boolean()],
  async (viewer, eventId, file, inParts) => {
    await ensureMayUpload(viewer, eventId);
    const problem = mediaFileProblem(file);
    ensure(!problem, problem ?? "");
    const remaining = await remainingStorage(viewer.id);
    ensure(
      file.size <= remaining,
      `Storage limit exceeded (${(Math.max(0, remaining) / 1024 ** 3).toFixed(2)}GB remaining). Please upgrade for more storage!`,
    );
    const mediaId = randomUUID();
    const key = originalKey(mediaId, file.name);
    const posterUrl = await signUpload(posterKey(mediaId), "image/jpeg");
    if (!inParts) {
      const url = await signUpload(key, file.type);
      return { mediaId, key, posterUrl, url, uploadId: null };
    }
    const uploadId = await createMultipartUpload(key, file.type);
    await db.insert(multipartUploadSessions).values({
      s3Key: key,
      uploadId,
      userId: viewer.id,
      eventId,
      expiresAt: new Date(Date.now() + SESSION_MS),
    });
    return { mediaId, key, posterUrl, url: null, uploadId };
  },
);

const upload = z.object({ key: z.string().max(300), uploadId: z.string() });

const isSession = ({ key, uploadId }: z.infer<typeof upload>) =>
  and(
    eq(multipartUploadSessions.s3Key, key),
    eq(multipartUploadSessions.uploadId, uploadId),
  );

async function findSession(viewer: Viewer, input: z.infer<typeof upload>) {
  const session = await db.query.multipartUploadSessions.findFirst({
    where: and(
      isSession(input),
      eq(multipartUploadSessions.userId, viewer.id),
      gt(multipartUploadSessions.expiresAt, new Date()),
    ),
  });
  ensure(session, "Invalid upload session");
  return session;
}

const partNumber = z.number().int().min(1).max(10_000);

export const signParts = userAction(
  "Failed to generate part URLs",
  [upload, z.array(partNumber).min(1).max(100)],
  async (viewer, input, parts) => {
    await findSession(viewer, input);
    const urls = await Promise.all(
      parts.map((number) => signPart({ ...input, partNumber: number })),
    );
    return { urls };
  },
);

export const completeParts = userAction(
  "Failed to complete upload",
  [
    upload,
    z
      .array(z.object({ ETag: z.string(), PartNumber: partNumber }))
      .min(1)
      .max(10_000),
  ],
  async (viewer, input, parts) => {
    const session = await findSession(viewer, input);
    if (session.completedAt) return;
    try {
      await completeMultipartUpload(input.key, input.uploadId, parts);
    } catch (error) {
      // Maybe it worked the time before, and only the answer got lost.
      if (!(await headObject(input.key))) throw error;
    }
    await db
      .update(multipartUploadSessions)
      .set({ completedAt: new Date() })
      .where(isSession(input));
  },
);

export const abortParts = userAction(
  "Failed to abort upload",
  [upload],
  async (viewer, input) => {
    await findSession(viewer, input);
    await abortMultipartUpload(input.key, input.uploadId);
    await db.delete(multipartUploadSessions).where(isSession(input));
  },
);

/** Which of these are in the album already, by name and size. */
export const findDuplicates = userAction(
  "Failed to check for duplicates",
  [id, z.array(fileInfo.pick({ name: true, size: true })).max(2000)],
  async (viewer, eventId, files) => {
    await ensureMayUpload(viewer, eventId);
    const names = [...new Set(files.map((file) => file.name))];
    const rows = names.length
      ? await db
          .select({ name: media.filename, size: media.fileSize })
          .from(media)
          .where(
            and(eq(media.eventId, eventId), inArray(media.filename, names)),
          )
      : [];
    const known = new Set(rows.map((row) => `${row.name}:${row.size}`));
    return {
      duplicates: files.flatMap((file, index) =>
        known.has(`${file.name}:${file.size}`) ? index : [],
      ),
    };
  },
);
