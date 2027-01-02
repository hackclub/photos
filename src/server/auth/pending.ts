import { and, eq, isNull, or } from "drizzle-orm";
import { auditLog } from "@/server/audit";
import { db } from "@/server/db";
import {
  eventAdmins,
  media,
  pendingEventAdmins,
  pendingMediaOwnership,
  pendingSeriesAdmins,
  seriesAdmins,
} from "@/server/db/schema";
import { forgetViewer } from "./viewer";

/** Owns photos of people who don't have an account yet. */
export const PENDING_OWNER_ID = "00000000-0000-0000-0000-0000000000ff";

/** Gives someone what was set aside for them before they had an account. */
export async function claimPending(user: {
  id: string;
  hackclubId: string;
  slackId: string | null;
}) {
  const { id: userId, slackId, hackclubId } = user;
  const note = (type: string, id: string, action: string, grant: string) =>
    auditLog(userId, "update", type, id, {
      action,
      pendingGrantId: grant,
      slackId,
      hackclubId,
    });
  const claimed = { claimedById: userId, claimedAt: new Date() };

  if (slackId) {
    const [albums, folders] = await Promise.all([
      db
        .update(pendingEventAdmins)
        .set(claimed)
        .where(
          and(
            eq(pendingEventAdmins.slackId, slackId),
            isNull(pendingEventAdmins.claimedAt),
          ),
        )
        .returning(),
      db
        .update(pendingSeriesAdmins)
        .set(claimed)
        .where(
          and(
            eq(pendingSeriesAdmins.slackId, slackId),
            isNull(pendingSeriesAdmins.claimedAt),
          ),
        )
        .returning(),
    ]);
    for (const { id, eventId } of albums) {
      await db
        .insert(eventAdmins)
        .values({ eventId, userId })
        .onConflictDoNothing();
      await note("event", eventId, "claim_pending_admin", id);
    }
    for (const { id, seriesId } of folders) {
      await db
        .insert(seriesAdmins)
        .values({ seriesId, userId })
        .onConflictDoNothing();
      await note("series", seriesId, "claim_pending_admin", id);
    }
    if (albums.length + folders.length > 0) forgetViewer(userId);
  }

  const photos = await db
    .update(pendingMediaOwnership)
    .set({ resolvedAt: new Date(), resolvedById: userId })
    .where(
      and(
        isNull(pendingMediaOwnership.resolvedAt),
        or(
          slackId ? eq(pendingMediaOwnership.slackId, slackId) : undefined,
          eq(pendingMediaOwnership.hackclubId, hackclubId),
        ),
      ),
    )
    .returning();
  for (const { id, mediaId } of photos) {
    await db
      .update(media)
      .set({ uploadedById: userId })
      .where(eq(media.id, mediaId));
    await note("media", mediaId, "claim_pending_ownership", id);
  }
}
