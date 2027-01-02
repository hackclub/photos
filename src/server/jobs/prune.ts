import { lte } from "drizzle-orm";
import { db } from "@/server/db";
import {
  faceCaptureSessions,
  multipartUploadSessions,
  rateLimitBuckets,
} from "@/server/db/schema";

/** Rows that only matter for a while. Nothing else removes them. */
export async function pruneExpired() {
  const now = new Date();
  await Promise.all([
    db
      .delete(multipartUploadSessions)
      .where(lte(multipartUploadSessions.expiresAt, now)),
    db
      .delete(faceCaptureSessions)
      .where(lte(faceCaptureSessions.expiresAt, now)),
    db.delete(rateLimitBuckets).where(lte(rateLimitBuckets.expiresAt, now)),
  ]);
}
