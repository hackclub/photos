import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull, lte, or } from "drizzle-orm";
import { db } from "@/server/db";
import { faceCaptureSessions } from "@/server/db/schema";

const SESSION_TTL_MS = 10 * 60 * 1000;

export type FaceCaptureSession = {
  userId: string;
  eventId?: string;
  eventName?: string;
  mode: "filter" | "blur";
  autoSuggestions: boolean;
  status: "created" | "opened" | "processing" | "completed" | "failed";
  createdAt: number;
  expiresAt: number;
  scanId?: string;
  error?: string;
};

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function toSession(
  row: typeof faceCaptureSessions.$inferSelect,
): FaceCaptureSession {
  return {
    userId: row.userId,
    eventId: row.eventId ?? undefined,
    eventName: row.eventName ?? undefined,
    mode: row.mode === "blur" ? "blur" : "filter",
    autoSuggestions: row.autoSuggestions,
    status: row.status as FaceCaptureSession["status"],
    createdAt: row.createdAt.getTime(),
    expiresAt: row.expiresAt.getTime(),
    scanId: row.scanId ?? undefined,
    error: row.error ?? undefined,
  };
}

export async function createFaceCaptureSession(input: {
  userId: string;
  eventId?: string;
  eventName?: string;
  mode: "filter" | "blur";
  autoSuggestions: boolean;
}) {
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  const [row] = await db
    .insert(faceCaptureSessions)
    .values({
      tokenHash: hashToken(token),
      userId: input.userId,
      eventId: input.eventId ?? null,
      eventName: input.eventName ?? null,
      mode: input.mode,
      autoSuggestions: input.autoSuggestions,
      status: "created",
      createdAt: now,
      expiresAt,
    })
    .returning();
  return { token, session: toSession(row) };
}

export async function getFaceCaptureSession(token: string) {
  if (!token || token.length > 128) return null;
  const [row] = await db
    .select()
    .from(faceCaptureSessions)
    .where(
      and(
        eq(faceCaptureSessions.tokenHash, hashToken(token)),
        gt(faceCaptureSessions.expiresAt, new Date()),
      ),
    )
    .limit(1);
  return row ? toSession(row) : null;
}

export async function markFaceCaptureOpened(token: string) {
  if (!token || token.length > 128) return null;
  const tokenHash = hashToken(token);
  const now = new Date();
  await db
    .update(faceCaptureSessions)
    .set({ status: "opened" })
    .where(
      and(
        eq(faceCaptureSessions.tokenHash, tokenHash),
        eq(faceCaptureSessions.status, "created"),
        gt(faceCaptureSessions.expiresAt, now),
      ),
    );
  return getFaceCaptureSession(token);
}

export async function claimFaceCaptureSession(token: string) {
  if (!token || token.length > 128) return null;
  const tokenHash = hashToken(token);
  const lease = randomBytes(24).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

  const [row] = await db
    .update(faceCaptureSessions)
    .set({
      status: "processing",
      error: null,
      lease,
      leaseExpiresAt: expiresAt,
      expiresAt,
    })
    .where(
      and(
        eq(faceCaptureSessions.tokenHash, tokenHash),
        gt(faceCaptureSessions.expiresAt, now),
        or(
          isNull(faceCaptureSessions.lease),
          lte(faceCaptureSessions.leaseExpiresAt, now),
        ),
        or(
          eq(faceCaptureSessions.status, "created"),
          eq(faceCaptureSessions.status, "opened"),
          eq(faceCaptureSessions.status, "failed"),
          eq(faceCaptureSessions.status, "processing"),
        ),
      ),
    )
    .returning();

  if (!row) return null;
  return { session: toSession(row), lease };
}

export async function completeFaceCaptureSession(
  token: string,
  scanId: string,
  lease: string,
) {
  if (!token || token.length > 128) return false;
  const updated = await db
    .update(faceCaptureSessions)
    .set({
      status: "completed",
      scanId,
      error: null,
      lease: null,
      leaseExpiresAt: null,
    })
    .where(
      and(
        eq(faceCaptureSessions.tokenHash, hashToken(token)),
        eq(faceCaptureSessions.lease, lease),
        eq(faceCaptureSessions.status, "processing"),
      ),
    )
    .returning({ tokenHash: faceCaptureSessions.tokenHash });
  return updated.length > 0;
}

export async function failFaceCaptureSession(
  token: string,
  error: string,
  lease: string,
) {
  if (!token || token.length > 128) return;
  await db
    .update(faceCaptureSessions)
    .set({
      status: "failed",
      error,
      lease: null,
      leaseExpiresAt: null,
    })
    .where(
      and(
        eq(faceCaptureSessions.tokenHash, hashToken(token)),
        eq(faceCaptureSessions.lease, lease),
      ),
    );
}

export async function revokeFaceCaptureSession(token: string, userId: string) {
  if (!token || token.length > 128) return false;
  const deleted = await db
    .delete(faceCaptureSessions)
    .where(
      and(
        eq(faceCaptureSessions.tokenHash, hashToken(token)),
        eq(faceCaptureSessions.userId, userId),
      ),
    )
    .returning({ tokenHash: faceCaptureSessions.tokenHash });
  return deleted.length > 0;
}
