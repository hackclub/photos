import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, inArray, isNull, lte, or } from "drizzle-orm";
import { db } from "@/server/db";
import { faceCaptureSessions as sessions } from "@/server/db/schema";

const TTL_MS = 10 * 60 * 1000;
const inTenMinutes = () => new Date(Date.now() + TTL_MS);

/** Only the hash is stored: the token is all it takes to scan for someone. */
const withToken = (token: string) =>
  eq(sessions.tokenHash, createHash("sha256").update(token).digest("hex"));

const notExpired = () => gt(sessions.expiresAt, new Date());

export type CaptureMode = "filter" | "blur";

export async function createCaptureSession(
  input: Pick<
    typeof sessions.$inferInsert,
    "userId" | "eventId" | "eventName" | "autoSuggestions"
  > & { mode: CaptureMode },
) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = inTenMinutes();
  await db.insert(sessions).values({
    ...input,
    tokenHash: createHash("sha256").update(token).digest("hex"),
    status: "created",
    createdAt: new Date(),
    expiresAt,
  });
  return { token, expiresAt };
}

export const findCaptureSession = (token: string) =>
  db.query.faceCaptureSessions.findFirst({
    where: and(withToken(token), notExpired()),
  });

export async function markCaptureOpened(token: string) {
  await db
    .update(sessions)
    .set({ status: "opened" })
    .where(and(withToken(token), eq(sessions.status, "created"), notExpired()));
  return findCaptureSession(token);
}

/** One phone at a time. Gives back the session with a lease, or nothing. */
export async function claimCaptureSession(token: string) {
  const expiresAt = inTenMinutes();
  const lease = randomBytes(24).toString("base64url");
  const [claimed] = await db
    .update(sessions)
    .set({
      status: "processing",
      error: null,
      lease,
      leaseExpiresAt: expiresAt,
      expiresAt,
    })
    .where(
      and(
        withToken(token),
        notExpired(),
        or(isNull(sessions.lease), lte(sessions.leaseExpiresAt, new Date())),
        inArray(sessions.status, ["created", "opened", "failed", "processing"]),
      ),
    )
    .returning();
  return claimed ? { ...claimed, lease } : null;
}

/** Ends a claimed capture with the scan, or with what went wrong. */
export async function finishCaptureSession(
  { tokenHash, lease }: { tokenHash: string; lease: string },
  result: { scanId: string } | { error: string },
) {
  await db
    .update(sessions)
    .set({
      status: "scanId" in result ? "completed" : "failed",
      error: null,
      ...result,
      lease: null,
      leaseExpiresAt: null,
    })
    .where(and(eq(sessions.tokenHash, tokenHash), eq(sessions.lease, lease)));
}

export async function revokeCaptureSession(token: string, userId: string) {
  const deleted = await db
    .delete(sessions)
    .where(and(withToken(token), eq(sessions.userId, userId)))
    .returning({ id: sessions.tokenHash });
  return deleted.length > 0;
}
