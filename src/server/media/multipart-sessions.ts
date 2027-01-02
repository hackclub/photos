import { and, eq, gt } from "drizzle-orm";
import { db } from "@/server/db";
import { multipartUploadSessions } from "@/server/db/schema";

const SESSION_TTL_MS = 6 * 60 * 60 * 1000;

export type MultipartUploadSession = {
  userId: string;
  eventId: string;
  s3Key: string;
  expiresAt: number;
  completedAt?: number;
};

export async function rememberMultipartSession(
  s3Key: string,
  uploadId: string,
  userId: string,
  eventId: string,
) {
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await db
    .insert(multipartUploadSessions)
    .values({
      s3Key,
      uploadId,
      userId,
      eventId,
      expiresAt,
      completedAt: null,
    })
    .onConflictDoUpdate({
      target: [multipartUploadSessions.s3Key, multipartUploadSessions.uploadId],
      set: {
        userId,
        eventId,
        expiresAt,
        completedAt: null,
      },
    });
}

export async function getMultipartSession(
  s3Key: string,
  uploadId: string,
  userId: string,
): Promise<MultipartUploadSession | null> {
  const [row] = await db
    .select()
    .from(multipartUploadSessions)
    .where(
      and(
        eq(multipartUploadSessions.s3Key, s3Key),
        eq(multipartUploadSessions.uploadId, uploadId),
        eq(multipartUploadSessions.userId, userId),
        gt(multipartUploadSessions.expiresAt, new Date()),
      ),
    )
    .limit(1);

  if (!row) return null;
  return {
    userId: row.userId,
    eventId: row.eventId,
    s3Key: row.s3Key,
    expiresAt: row.expiresAt.getTime(),
    completedAt: row.completedAt?.getTime(),
  };
}

export async function forgetMultipartSession(s3Key: string, uploadId: string) {
  await db
    .delete(multipartUploadSessions)
    .where(
      and(
        eq(multipartUploadSessions.s3Key, s3Key),
        eq(multipartUploadSessions.uploadId, uploadId),
      ),
    );
}

export async function markMultipartSessionCompleted(
  s3Key: string,
  uploadId: string,
) {
  await db
    .update(multipartUploadSessions)
    .set({ completedAt: new Date() })
    .where(
      and(
        eq(multipartUploadSessions.s3Key, s3Key),
        eq(multipartUploadSessions.uploadId, uploadId),
        gt(multipartUploadSessions.expiresAt, new Date()),
      ),
    );
}
