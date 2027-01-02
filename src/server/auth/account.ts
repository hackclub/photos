import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";
import { logger } from "@/server/logger";
import { fetchIdentity, refreshTokens, type Tokens } from "./hack-club";
import { claimPending } from "./pending";
import type { OnboardingUser } from "./session";

type User = typeof users.$inferSelect;

/** Saves what Hack Club told us about someone who already has an account. */
export async function updateAccount(user: User, identity: OnboardingUser) {
  const [updated] = await db
    .update(users)
    .set({
      slackId: identity.slackId,
      verificationStatus: identity.verificationStatus,
      hcaAccessToken: identity.hcaAccessToken,
      hcaRefreshToken: identity.hcaRefreshToken ?? user.hcaRefreshToken,
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id))
    .returning();
  await claimPending(updated);
  return updated;
}

/** Checks with Hack Club again. Null when they have to sign in again. */
export async function refreshAccount(userId: string) {
  try {
    const user = await db.query.users.findFirst({
      where: and(eq(users.id, userId), isNull(users.deletedAt)),
    });
    if (!user?.hcaAccessToken) return null;
    const tokens: Tokens = {
      accessToken: user.hcaAccessToken,
      refreshToken: user.hcaRefreshToken ?? undefined,
    };
    const identity =
      (await fetchIdentity(tokens)) ??
      (tokens.refreshToken
        ? await fetchIdentity(await refreshTokens(tokens.refreshToken))
        : null);
    return identity ? await updateAccount(user, identity) : null;
  } catch (error) {
    logger.error(`Refreshing the account of ${userId} failed`, error);
    return null;
  }
}
