import { and, eq } from "drizzle-orm";
import { auditLog } from "@/server/audit";
import { inBackground } from "@/server/background";
import { db } from "@/server/db";
import {
  eventParticipants,
  faceBlurSubscriptions,
  facePrivacyPreferences,
  faceScans,
} from "@/server/db/schema";
import { AppError, ensure } from "@/server/errors";
import { logger } from "@/server/logger";
import { decryptFaceTemplate, encryptFaceTemplate } from "./crypto";
import { ensureEventFaceIndex, queuePendingScans } from "./indexing";
import { findFaceScan, refreshEventSuggestions } from "./matching";
import { vision } from "./vision-client";

const SAME_PERSON = 0.55;

/** Checks a camera capture and makes it the person's face scan. */
export async function enrollFace({
  userId,
  eventId,
  frames,
  highQuality,
  autoSuggestions,
}: {
  userId: string;
  /** Missing in onboarding, where there's no album yet. */
  eventId?: string;
  frames: Buffer[];
  highQuality: boolean;
  autoSuggestions: boolean;
}) {
  const check = await vision.checkLiveness(
    frames.map((frame) => frame.toString("base64")),
    highQuality,
  );
  if (!check.ok) {
    throw new AppError("Face capture did not pass verification", 422, {
      reason: check.reason,
    });
  }
  const previous = await findFaceScan(userId);
  if (previous?.templateEncrypted) {
    const { similarity } = await vision.compare(
      decryptFaceTemplate(previous.templateEncrypted),
      check.template,
    );
    if (similarity < SAME_PERSON) {
      throw new AppError(
        "This capture does not match your existing face scan",
        422,
        { reason: "FACE_MISMATCH" },
      );
    }
  }

  const now = new Date();
  const scan = await db.transaction(async (tx) => {
    await tx
      .update(faceScans)
      .set({ isActive: false, updatedAt: now })
      .where(eq(faceScans.userId, userId));
    const [created] = await tx
      .insert(faceScans)
      .values({
        userId,
        status: "ready",
        isActive: true,
        highQuality,
        templateEncrypted: encryptFaceTemplate(check.template),
        quality: check.face.quality,
        spoof: check.spoof,
        spoofQuality: check.spoofQuality,
        completedAt: now,
      })
      .returning({
        id: faceScans.id,
        quality: faceScans.quality,
        highQuality: faceScans.highQuality,
        createdAt: faceScans.createdAt,
      });
    const consent = {
      matchingEnabled: true,
      consentedAt: now,
      revokedAt: null,
    };
    await tx
      .insert(facePrivacyPreferences)
      .values({ userId, autoSuggestionsEnabled: autoSuggestions, ...consent })
      // What they picked in their settings before still counts.
      .onConflictDoUpdate({
        target: facePrivacyPreferences.userId,
        set: { ...consent, updatedAt: now },
      });
    return created;
  });

  inBackground("Matching a new face scan", async () => {
    await auditLog(userId, "create", "face_scan", scan.id, {
      highQuality,
      autoSuggestions,
    });
    if (eventId && (await ensureEventFaceIndex(eventId)).enabled) {
      await queuePendingScans({ eventId });
    }
    await matchJoinedAlbums(userId);
  });
  return scan;
}

/** Looks for a person in an album they joined, when they want that. */
export async function matchJoinedAlbum(eventId: string, userId: string) {
  const [scan, preferences, blur] = await Promise.all([
    findFaceScan(userId),
    db.query.facePrivacyPreferences.findFirst({
      where: eq(facePrivacyPreferences.userId, userId),
    }),
    db.query.faceBlurSubscriptions.findFirst({
      where: and(
        eq(faceBlurSubscriptions.eventId, eventId),
        eq(faceBlurSubscriptions.userId, userId),
        eq(faceBlurSubscriptions.active, true),
      ),
      columns: { userId: true },
    }),
  ]);
  if (!scan || !preferences?.matchingEnabled) return;
  if (!preferences.autoSuggestionsEnabled && !blur) return;
  await ensureEventFaceIndex(eventId);
  // With photos still to scan, this happens once they're done.
  const { queued } = await queuePendingScans({ eventId });
  if (queued === 0) await refreshEventSuggestions(eventId, userId);
}

export async function matchJoinedAlbums(userId: string) {
  const joined = await db.query.eventParticipants.findMany({
    where: eq(eventParticipants.userId, userId),
    columns: { eventId: true },
  });
  for (const { eventId } of joined) {
    await matchJoinedAlbum(eventId, userId).catch((error) =>
      logger.error("Refreshing face suggestions failed", error),
    );
  }
}

export async function ensureMatchingEnabled(userId: string) {
  const preferences = await db.query.facePrivacyPreferences.findFirst({
    where: eq(facePrivacyPreferences.userId, userId),
  });
  ensure(
    preferences?.matchingEnabled,
    "Face matching is disabled in your privacy settings",
    403,
  );
  return preferences;
}
