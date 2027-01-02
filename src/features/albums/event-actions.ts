"use server";
import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { auditLog } from "@/server/audit";
import { claimPendingAdminGrantsForUser } from "@/server/auth/pending-admins";
import {
  can,
  getUserContext,
  invalidateUserContext,
} from "@/server/auth/policy";
import { getSession } from "@/server/auth/session";
import { db } from "@/server/db";
import {
  eventFaceIndexes,
  eventParticipants,
  events,
  media,
} from "@/server/db/schema";
import {
  prepareJoinedEventFaceMatching,
  rebuildEventFaceIndex,
} from "@/server/faces/indexing";
import { deleteVisionGallery } from "@/server/faces/vision-client";
import { logger } from "@/server/logger";
import {
  deleteBatchMedia,
  deleteMediaAndThumbnail,
} from "@/server/media/thumbnail";
import { publicEvent } from "./public-data";
export async function joinEvent(eventId: string, inviteCode?: string) {
  const session = await getSession();
  const user = await getUserContext(session?.id);
  if (!user) {
    return { success: false, error: "Unauthorized" };
  }
  const event = await db.query.events.findFirst({
    where: eq(events.id, eventId),
  });
  if (!event) {
    return { success: false, error: "Album not found" };
  }
  if (!(await can(user, "join", "event", event))) {
    return { success: false, error: "Forbidden" };
  }
  const existingParticipant = await db.query.eventParticipants.findFirst({
    where: and(
      eq(eventParticipants.eventId, eventId),
      eq(eventParticipants.userId, user.id),
    ),
  });
  if (existingParticipant) {
    after(() =>
      prepareJoinedEventFaceMatching(eventId, user.id).catch((error) =>
        logger.error("Failed to refresh face suggestions after join", error),
      ),
    );
    return { success: true };
  }
  const isAdmin = await can(user, "manage", "event", event);
  if (!isAdmin && event.requiresInvite) {
    if (!inviteCode) {
      return { success: false, error: "Invite code required" };
    }
    if (event.inviteCode !== inviteCode) {
      return { success: false, error: "Invalid invite code" };
    }
  }
  await db.insert(eventParticipants).values({
    eventId: event.id,
    userId: user.id,
  });
  await claimPendingAdminGrantsForUser({ id: user.id, slackId: user.slackId });
  await auditLog(user.id, "join", "event", event.id);
  after(() =>
    prepareJoinedEventFaceMatching(event.id, user.id).catch((error) =>
      logger.error("Failed to refresh face suggestions after join", error),
    ),
  );
  revalidatePath(`/events/${event.slug}`);
  revalidatePath("/events");
  return { success: true };
}
export async function leaveEvent(eventId: string) {
  const session = await getSession();
  const user = await getUserContext(session?.id);
  if (!user) {
    return { success: false, error: "Unauthorized" };
  }
  const event = await db.query.events.findFirst({
    where: eq(events.id, eventId),
  });
  if (!event) {
    return { success: false, error: "Album not found" };
  }
  if (!(await can(user, "leave", "event", event))) {
    return { success: false, error: "Forbidden" };
  }
  const userMedia = await db.query.media.findMany({
    where: and(eq(media.eventId, eventId), eq(media.uploadedById, user.id)),
  });
  // Leaving isn't a way to delete what only admins may delete.
  const { successfulIds } = await deleteBatchMedia(
    userMedia.filter(
      (item) => user.isGlobalAdmin || !item.globalAdminOnlyDelete,
    ),
  );
  if (successfulIds.length > 0) {
    await db.delete(media).where(inArray(media.id, successfulIds));
    await rebuildEventFaceIndex(eventId).catch((error) =>
      logger.error("Failed to rebuild face index after leaving event", error),
    );
  }
  await db
    .delete(eventParticipants)
    .where(
      and(
        eq(eventParticipants.eventId, eventId),
        eq(eventParticipants.userId, user.id),
      ),
    );
  await auditLog(user.id, "leave", "event", event.id);
  revalidatePath(`/events/${event.slug}`);
  revalidatePath("/events");
  return { success: true };
}
export async function deleteEvent(eventId: string) {
  const session = await getSession();
  const user = await getUserContext(session?.id);
  if (!user) {
    return { success: false, error: "Unauthorized" };
  }
  const event = await db.query.events.findFirst({
    where: eq(events.id, eventId),
  });
  if (!event) {
    return { success: false, error: "Album not found" };
  }
  if (!(await can(user, "delete", "event", event))) {
    return { success: false, error: "Forbidden" };
  }
  const eventMedia = await db.query.media.findMany({
    where: eq(media.eventId, event.id),
  });
  const { successfulIds, hasErrors: hasMediaDeletionErrors } =
    await deleteBatchMedia(eventMedia);
  let bannerDeletionError = false;
  if (event.bannerS3Key) {
    try {
      await deleteMediaAndThumbnail(event.bannerS3Key, null);
    } catch (error) {
      logger.error("Error deleting banner from S3:", error);
      bannerDeletionError = true;
    }
  }
  if (hasMediaDeletionErrors || bannerDeletionError) {
    if (successfulIds.length > 0) {
      await db.delete(media).where(inArray(media.id, successfulIds));
      await rebuildEventFaceIndex(event.id).catch((error) =>
        logger.error("Failed to rebuild partially deleted face index", error),
      );
    }
    return {
      success: false,
      error:
        "Failed to delete some files from storage. Album was not deleted, but successfully deleted files were removed.",
    };
  }
  const faceIndex = await db.query.eventFaceIndexes.findFirst({
    where: eq(eventFaceIndexes.eventId, event.id),
    columns: { galleryId: true },
  });
  if (faceIndex?.galleryId) {
    try {
      await deleteVisionGallery(faceIndex.galleryId);
    } catch (error) {
      logger.error("Failed to delete event face gallery", error);
      return {
        success: false,
        error: "Failed to delete the album face index. Try again.",
      };
    }
  }
  await db.delete(events).where(eq(events.id, event.id));
  await auditLog(user.id, "delete", "event", event.id);
  revalidatePath("/events");
  revalidatePath("/admin/events");
  return { success: true };
}
interface EventInput {
  name: string;
  slug: string;
  description?: string;
  visibility?: "public" | "auth_required" | "unlisted";
  requiresInvite?: boolean;
  eventDate?: string | Date;
  location?: string;
  locationCity?: string;
  locationCountry?: string;
  latitude?: string | number;
  longitude?: string | number;
  seriesId?: string;
}
export async function updateEvent(eventId: string, data: EventInput) {
  const session = await getSession();
  const user = await getUserContext(session?.id);
  if (!user) {
    return { success: false, error: "Unauthorized" };
  }
  const event = await db.query.events.findFirst({
    where: eq(events.id, eventId),
  });
  if (!event) {
    return { success: false, error: "Album not found" };
  }
  if (!(await can(user, "update", "event", event))) {
    return { success: false, error: "Forbidden" };
  }
  const {
    name,
    description,
    visibility,
    requiresInvite,
    eventDate,
    location,
    locationCity,
    locationCountry,
    latitude,
    longitude,
    slug,
    seriesId,
  } = data;
  const nextSeriesId = seriesId || null;
  if (nextSeriesId !== event.seriesId && !user.isGlobalAdmin) {
    return { success: false, error: "Only global admins can move albums" };
  }
  let inviteCode = event.inviteCode;
  if (requiresInvite && !inviteCode) {
    const { randomBytes } = await import("node:crypto");
    inviteCode = randomBytes(16).toString("hex");
  } else if (!requiresInvite) {
    inviteCode = null;
  }
  try {
    const [updatedEvent] = await db
      .update(events)
      .set({
        name,
        slug,
        description,
        visibility,
        requiresInvite,
        inviteCode,
        seriesId: nextSeriesId,
        eventDate: eventDate ? new Date(eventDate) : null,
        location: location || null,
        locationCity: locationCity || null,
        locationCountry: locationCountry || null,
        latitude: latitude ? parseFloat(String(latitude)) : null,
        longitude: longitude ? parseFloat(String(longitude)) : null,
        updatedAt: new Date(),
      })
      .where(eq(events.id, event.id))
      .returning();
    await auditLog(user.id, "update", "event", event.id, {
      changes: Object.keys(data),
    });
    revalidatePath(`/events/${updatedEvent.slug}`);
    revalidatePath("/events");
    revalidatePath("/admin/events");
    return { success: true, event: publicEvent(updatedEvent) };
  } catch (error: any) {
    logger.error("Update event error:", error);
    if (error?.code === "23505") {
      if (
        error?.constraint_name === "events_slug_unique" ||
        error?.constraint === "events_slug_unique"
      ) {
        return {
          success: false,
          error: "An album with this slug already exists.",
        };
      }
    }
    const errorMessage =
      error instanceof Error ? error.message : "Failed to update album";
    return { success: false, error: errorMessage };
  }
}
export async function regenerateInviteCode(eventId: string) {
  const session = await getSession();
  const user = await getUserContext(session?.id);
  if (!user) {
    return { success: false, error: "Unauthorized" };
  }
  const event = await db.query.events.findFirst({
    where: eq(events.id, eventId),
  });
  if (!event) {
    return { success: false, error: "Album not found" };
  }
  if (!(await can(user, "update", "event", event))) {
    return { success: false, error: "Forbidden" };
  }
  const { randomBytes } = await import("node:crypto");
  const inviteCode = randomBytes(16).toString("hex");
  try {
    await db
      .update(events)
      .set({
        inviteCode,
        updatedAt: new Date(),
      })
      .where(eq(events.id, event.id));
    await auditLog(user.id, "update", "event", event.id, {
      action: "regenerate_invite_code",
    });
    revalidatePath(`/events/${event.slug}`);
    return { success: true, inviteCode };
  } catch (error: unknown) {
    logger.error("Regenerate invite code error:", error);
    const errorMessage =
      error instanceof Error
        ? error.message
        : "Failed to regenerate invite code";
    return {
      success: false,
      error: errorMessage,
    };
  }
}
export async function getEvent(eventId: string) {
  const session = await getSession();
  const user = await getUserContext(session?.id);
  const event = await db.query.events.findFirst({
    where: eq(events.id, eventId),
    with: {
      series: true,
    },
  });
  if (!event) {
    return { success: false, error: "Album not found" };
  }
  if (!(await can(user, "view", "event", event))) {
    return { success: false, error: "Unauthorized" };
  }
  if (await can(user, "manage", "event", event)) {
    return { success: true, event };
  }
  return { success: true, event: publicEvent(event) };
}
export async function createEvent(data: EventInput) {
  const session = await getSession();
  const user = await getUserContext(session?.id);
  if (!user) {
    return { success: false, error: "Unauthorized" };
  }
  if (!(await can(user, "create", "event"))) {
    return { success: false, error: "Forbidden" };
  }
  const {
    name,
    description,
    visibility,
    requiresInvite,
    eventDate,
    location,
    locationCity,
    locationCountry,
    latitude,
    longitude,
    slug,
    seriesId,
  } = data;
  if (!user.isGlobalAdmin) {
    if (!seriesId) {
      return { success: false, error: "Folder is required" };
    }
    const canCreateInSeries = user.seriesAdmins.some(
      (admin) => admin.seriesId === seriesId,
    );
    if (!canCreateInSeries) {
      return { success: false, error: "Forbidden" };
    }
  }
  if (!name.trim()) {
    return { success: false, error: "Album name is required" };
  }
  if (!slug.trim()) {
    return { success: false, error: "Album slug is required" };
  }
  let inviteCode = null;
  if (requiresInvite) {
    const { randomBytes } = await import("node:crypto");
    inviteCode = randomBytes(16).toString("hex");
  }
  try {
    const [newEvent] = await db
      .insert(events)
      .values({
        name,
        slug,
        description,
        visibility,
        requiresInvite,
        inviteCode,
        seriesId: seriesId || null,
        eventDate: eventDate ? new Date(eventDate) : null,
        location: location || null,
        locationCity: locationCity || null,
        locationCountry: locationCountry || null,
        latitude: latitude ? parseFloat(String(latitude)) : null,
        longitude: longitude ? parseFloat(String(longitude)) : null,
        createdById: user.id,
      })
      .returning();
    const { eventAdmins } = await import("@/server/db/schema");
    await db.insert(eventAdmins).values({
      eventId: newEvent.id,
      userId: user.id,
    });
    invalidateUserContext(user.id);
    await auditLog(user.id, "create", "event", newEvent.id, {
      name,
      slug,
    });
    revalidatePath("/events");
    revalidatePath("/admin/events");
    return { success: true, event: publicEvent(newEvent) };
  } catch (error: any) {
    logger.error("Create event error:", error);
    if (error?.code === "23505") {
      if (
        error?.constraint_name === "events_slug_unique" ||
        error?.constraint === "events_slug_unique"
      ) {
        return {
          success: false,
          error: "An album with this slug already exists.",
        };
      }
      if (error?.constraint_name === "events_invite_code_unique") {
        return {
          success: false,
          error: "Invite code generation conflicted. Please try again.",
        };
      }
    }
    const errorMessage =
      error instanceof Error ? error.message : "Failed to create album";
    return { success: false, error: errorMessage };
  }
}
export async function checkSlugAvailability(slug: string) {
  const session = await getSession();
  const user = await getUserContext(session?.id);
  if (!user || !(await can(user, "create", "event", null))) {
    return { available: true };
  }
  const existingEvent = await db.query.events.findFirst({
    where: eq(events.slug, slug),
  });
  return { available: !existingEvent };
}
