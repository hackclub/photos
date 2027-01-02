import "server-only";
import { eq } from "drizzle-orm";
import { auditLog } from "@/server/audit";
import { claimPending } from "@/server/auth/pending";
import type { OnboardingUser } from "@/server/auth/session";
import { forgetViewer, type Viewer } from "@/server/auth/viewer";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";
import { ensure } from "@/server/errors";
import { refreshPages } from "@/server/revalidate";
import { ensureHandleIsFree } from "./handle";

/** The last step of signing up: an account only exists once it has a handle. */
export async function finishOnboarding(
  viewer: Viewer | null,
  fresh: OnboardingUser | null,
  wanted: string,
) {
  ensure(!viewer?.isBanned, "Unauthorized", 401);
  ensure(viewer || fresh, "Unauthorized", 401);
  await ensureHandleIsFree(wanted, viewer?.id);

  const named = { handle: wanted, preferredName: null };
  const [user] = viewer
    ? await db
        .update(users)
        .set({ ...named, updatedAt: new Date() })
        .where(eq(users.id, viewer.id))
        .returning()
    : await db
        .insert(users)
        .values({ ...named, ...fresh!, name: wanted })
        .onConflictDoUpdate({
          target: users.hackclubId,
          set: { ...named, updatedAt: new Date() },
        })
        .returning();
  await claimPending(user);
  forgetViewer(user.id);
  await auditLog(user.id, viewer ? "update" : "create", "user", user.id, {
    action: "onboarding",
    handle: wanted,
  });
  refreshPages();
  return user;
}
