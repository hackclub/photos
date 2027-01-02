import "server-only";
import { eq } from "drizzle-orm";
import { isValidSlackId, normalizeSlackId } from "@/lib/slack-id";
import { isUuid } from "@/lib/uuid";
import { PENDING_OWNER_ID } from "@/server/auth/pending";
import { db } from "@/server/db";
import { pendingMediaOwnership, users } from "@/server/db/schema";
import { ensure } from "@/server/errors";

/**
 * Who an admin key uploads for: a user ID, a Slack ID or a Hack Club ID.
 * Someone without an account gets their photos once they make one.
 */
export async function resolveOwner(input: string) {
  const value = input.trim();
  ensure(
    value && value.length <= 200,
    "uploadedById must be a user UUID, Slack user ID, or Hack Club ID",
  );
  const slackId = isValidSlackId(value) ? normalizeSlackId(value) : null;
  const user = await db.query.users.findFirst({
    where: isUuid(value)
      ? eq(users.id, value)
      : slackId
        ? eq(users.slackId, slackId)
        : eq(users.hackclubId, value),
    columns: { id: true, isBanned: true },
  });
  ensure(!user?.isBanned, "That user is banned", 404);
  ensure(user || !isUuid(value), "User not found", 404);
  return {
    userId: user?.id ?? PENDING_OWNER_ID,
    pending: user ? null : { slackId, hackclubId: slackId ? null : value },
  };
}
export type Owner = Awaited<ReturnType<typeof resolveOwner>>;

export async function reserveFor(
  mediaId: string,
  pending: NonNullable<Owner["pending"]>,
  actorId: string,
) {
  await db.insert(pendingMediaOwnership).values({
    mediaId,
    ...pending,
    showPlaceholder: true,
    previousOwnerId: actorId,
    createdById: actorId,
  });
}
