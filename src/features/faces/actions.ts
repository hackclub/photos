"use server";

import { and, eq, inArray, isNotNull, like, sql } from "drizzle-orm";
import { z } from "zod";
import { adminAction, id, userAction } from "@/server/action";
import { auditLog } from "@/server/audit";
import { inBackground } from "@/server/background";
import { db } from "@/server/db";
import {
  eventFaceIndexes,
  faceBlurSubscriptions,
  faceMatchSuggestions,
  facePrivacyPreferences,
  faceScans,
  faceSystemSettings,
  media,
  mediaFaceDetections,
  mediaFaceScans,
} from "@/server/db/schema";
import { matchJoinedAlbums } from "@/server/faces/enroll";
import {
  disableEventFaceIndex,
  ensureEventFaceIndex,
  queuePendingScans,
  syncFaceJobs,
} from "@/server/faces/indexing";
import { vision } from "@/server/faces/vision-client";
import { refreshPages } from "@/server/revalidate";

// ------------------------------------------------------------- your own ----

const privacyInput = z.object({
  matchingEnabled: z.boolean(),
  autoSuggestionsEnabled: z.boolean(),
  hideProfile: z.boolean(),
  hideMentions: z.boolean(),
  hideAiSuggestions: z.boolean(),
});
export type PrivacyInput = z.infer<typeof privacyInput>;

export const updatePrivacy = userAction(
  "Failed to save your privacy settings",
  [privacyInput],
  async (viewer, input) => {
    const userId = viewer.id;
    const now = new Date();
    const before = await db.query.facePrivacyPreferences.findFirst({
      where: eq(facePrivacyPreferences.userId, userId),
    });
    await db.transaction(async (tx) => {
      const values = {
        ...input,
        consentedAt: input.matchingEnabled ? now : undefined,
        revokedAt: input.matchingEnabled ? null : now,
        updatedAt: now,
      };
      await tx
        .insert(facePrivacyPreferences)
        .values({ userId, ...values })
        .onConflictDoUpdate({
          target: facePrivacyPreferences.userId,
          set: values,
        });
      if (input.matchingEnabled) return;
      await tx
        .delete(faceMatchSuggestions)
        .where(
          and(
            eq(faceMatchSuggestions.userId, userId),
            eq(faceMatchSuggestions.status, "pending"),
          ),
        );
      await tx
        .update(faceBlurSubscriptions)
        .set({ active: false, updatedAt: now })
        .where(eq(faceBlurSubscriptions.userId, userId));
    });
    await auditLog(userId, "update", "privacy_preferences", userId, input);
    const wants = (choice?: typeof before | PrivacyInput) =>
      Boolean(choice?.matchingEnabled && choice.autoSuggestionsEnabled);
    if (wants(input) && !wants(before)) {
      inBackground("Matching faces again", () => matchJoinedAlbums(userId));
    }
    refreshPages();
  },
);

export const deleteAllFaceData = userAction(
  "Failed to delete your face data",
  [],
  async ({ id: userId }) => {
    await db.transaction(async (tx) => {
      await tx
        .delete(faceBlurSubscriptions)
        .where(eq(faceBlurSubscriptions.userId, userId));
      await tx.delete(faceScans).where(eq(faceScans.userId, userId));
      const off = {
        matchingEnabled: false,
        autoSuggestionsEnabled: false,
        revokedAt: new Date(),
        updatedAt: new Date(),
      };
      await tx
        .insert(facePrivacyPreferences)
        .values({ userId, ...off })
        .onConflictDoUpdate({
          target: facePrivacyPreferences.userId,
          set: off,
        });
    });
    await auditLog(userId, "delete", "face_data", userId);
    refreshPages();
  },
);

// --------------------------------------------------------------- admins ----

const fraction = z.number().min(0).max(1);

export const updateFaceSettings = adminAction(
  "Failed to save the settings",
  [
    z.object({
      scanNewUploads: z.boolean(),
      autoSuggestions: z.boolean(),
      algorithm: z.enum(["fast", "accurate", "very-accurate"]),
      maxFaces: z.number().int().min(1).max(500),
      suggestionThreshold: fraction,
      blurThreshold: fraction,
    }),
  ],
  async (viewer, input) => {
    const values = { ...input, updatedAt: new Date() };
    await db
      .insert(faceSystemSettings)
      .values({ id: "global", ...values })
      .onConflictDoUpdate({ target: faceSystemSettings.id, set: values });
    await auditLog(
      viewer.id,
      "update",
      "face_system_settings",
      "global",
      input,
    );
  },
);

/** One album, or all of them. */
export const scanMissingFaces = adminAction(
  "Failed to start scanning",
  [id.optional()],
  async (viewer, eventId) => {
    const eventIds = eventId
      ? [eventId]
      : (
          await db
            .selectDistinct({ eventId: media.eventId })
            .from(media)
            .where(like(media.mimeType, "image/%"))
        ).map((row) => row.eventId);
    let queued = 0;
    for (const albumId of eventIds) {
      await ensureEventFaceIndex(albumId);
      queued += (await queuePendingScans({ eventId: albumId })).queued;
    }
    await auditLog(viewer.id, "create", "face_index_batch", eventId ?? "all", {
      events: eventIds.length,
      queued,
    });
    return { events: eventIds.length, queued };
  },
);

export const setEventFaceIndexing = adminAction(
  "Failed to change the album",
  [id, z.boolean()],
  async (viewer, eventId, enabled) => {
    if (enabled) await ensureEventFaceIndex(eventId, { enable: true });
    else await disableEventFaceIndex(eventId);
    await auditLog(viewer.id, "update", "event_face_index", eventId, {
      enabled,
    });
  },
);

export const syncFaces = adminAction(
  "Failed to fetch the results",
  [],
  async () => syncFaceJobs(250),
);

export const controlFaceQueue = adminAction(
  "Failed to control the queue",
  [z.enum(["pause", "resume", "stop"])],
  async (viewer, action) => {
    await vision.controlQueue(action);
    const updatedAt = new Date();
    await db
      .update(faceSystemSettings)
      .set({ paused: action === "pause", updatedAt })
      .where(eq(faceSystemSettings.id, "global"));
    if (action === "stop") {
      await db
        .update(mediaFaceScans)
        .set({ status: "cancelled", updatedAt })
        .where(inArray(mediaFaceScans.status, ["queued", "processing"]));
    }
    await auditLog(viewer.id, "update", "face_queue", action);
  },
);

export const cancelFaceJob = adminAction(
  "Failed to cancel the job",
  [z.string().min(1).max(200)],
  async (viewer, jobId) => {
    await vision.cancelJob(jobId);
    await db
      .update(mediaFaceScans)
      .set({ status: "cancelled", updatedAt: new Date() })
      .where(eq(mediaFaceScans.workerJobId, jobId));
    await auditLog(viewer.id, "update", "face_job", jobId, {
      status: "cancelled",
    });
  },
);

export const deleteAllFaceIndexing = adminAction(
  "Failed to delete the face indexes",
  [],
  async (viewer) => {
    await vision.controlQueue("stop").catch(() => undefined);
    const indexes = await db
      .select({ galleryId: sql<string>`${eventFaceIndexes.galleryId}` })
      .from(eventFaceIndexes)
      .where(isNotNull(eventFaceIndexes.galleryId));
    await db.transaction(async (tx) => {
      await tx.delete(faceMatchSuggestions);
      await tx.delete(mediaFaceDetections);
      await tx.delete(mediaFaceScans);
      await tx.delete(eventFaceIndexes);
    });
    const results = await Promise.allSettled(
      indexes.map(({ galleryId }) => vision.deleteGallery(galleryId)),
    );
    const galleries = results.filter((r) => r.status === "fulfilled").length;
    await auditLog(viewer.id, "delete", "face_indexing", "all", { galleries });
    return { galleries };
  },
);
