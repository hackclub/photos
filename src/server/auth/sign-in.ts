import { eq } from "drizzle-orm";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";
import { updateAccount } from "./account";
import { exchangeCode, fetchIdentity } from "./hack-club";
import type { OnboardingUser } from "./session";

export type SignIn =
  | { kind: "member"; user: typeof users.$inferSelect }
  | { kind: "new"; identity: OnboardingUser }
  | { kind: "moved"; message: string }
  | { kind: "refused"; reason: string };

/** Who came back from Hack Club. The web and the app each do their own rest. */
export async function resolveSignIn(code: string): Promise<SignIn> {
  const identity = await fetchIdentity(await exchangeCode(code));
  if (!identity) return { kind: "refused", reason: "auth_failed" };

  const account = await db.query.users.findFirst({
    where: eq(users.hackclubId, identity.hackclubId),
  });
  if (!account) return { kind: "new", identity };

  if (account.migrationMode && account.migratedToUserId) {
    const target = await db.query.users.findFirst({
      where: eq(users.id, account.migratedToUserId),
    });
    if (!target || target.isBanned || target.deletedAt) {
      return { kind: "refused", reason: "migration_target_unavailable" };
    }
    if (account.migrationMode === "notify") {
      const message =
        account.migrationMessage ??
        "You have been migrated. Please log in with your other account.";
      return { kind: "moved", message };
    }
    return { kind: "member", user: target };
  }
  if (account.deletedAt) return { kind: "refused", reason: "account_deleted" };
  return { kind: "member", user: await updateAccount(account, identity) };
}
