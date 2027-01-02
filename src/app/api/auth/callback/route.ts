import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { updateAccount } from "@/server/auth/account";
import { exchangeCode, fetchIdentity } from "@/server/auth/hack-club";
import {
  consumeOAuthState,
  createOnboardingSession,
  createSession,
  deleteSessions,
} from "@/server/auth/session";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";
import { logger } from "@/server/logger";

const failed = (reason: string) =>
  `/auth/error?error=${encodeURIComponent(reason)}`;

/** Signs them in, and says which page is next. */
async function finishSignIn(code: string, callbackUrl: string) {
  const identity = await fetchIdentity(await exchangeCode(code));
  if (!identity) return failed("auth_failed");

  const account = await db.query.users.findFirst({
    where: eq(users.hackclubId, identity.hackclubId),
  });
  if (!account) {
    await createOnboardingSession(identity);
    return "/onboarding";
  }

  let user = account;
  if (account.migrationMode && account.migratedToUserId) {
    const target = await db.query.users.findFirst({
      where: eq(users.id, account.migratedToUserId),
    });
    if (!target || target.isBanned || target.deletedAt) {
      return failed("migration_target_unavailable");
    }
    if (account.migrationMode === "notify") {
      const message =
        account.migrationMessage ??
        "You have been migrated. Please log in with your other account.";
      return `/auth/migrated?message=${encodeURIComponent(message)}`;
    }
    user = target;
  } else {
    if (account.deletedAt) return failed("account_deleted");
    user = await updateAccount(account, identity);
  }
  if (user.isBanned) return "/banned";
  await createSession(user.id);
  return user.handle ? callbackUrl : "/onboarding";
}

export async function GET(request: NextRequest) {
  const search = request.nextUrl.searchParams;
  const callbackUrl = await consumeOAuthState(search.get("state"));
  const code = search.get("code");
  const error =
    search.get("error") ??
    (code ? (callbackUrl ? null : "invalid_state") : "no_code");
  let next = failed(error ?? "auth_failed");
  await deleteSessions();
  if (!error && code && callbackUrl) {
    try {
      next = await finishSignIn(code, callbackUrl);
    } catch (reason) {
      logger.error("Signing in failed", reason);
    }
  } else logger.warn(`Sign-in was refused: ${error}`);
  redirect(next);
}
