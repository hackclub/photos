"use server";

import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { z } from "zod";
import { id, publicAction, userAction } from "@/server/action";
import { auditLog } from "@/server/audit";
import { claimPending } from "@/server/auth/pending";
import {
  createSession,
  deleteSessions,
  getOnboardingSession,
} from "@/server/auth/session";
import { forgetViewer } from "@/server/auth/viewer";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";
import { ensure } from "@/server/errors";
import { refreshPages } from "@/server/revalidate";
import { deleteUserContent } from "./deletion";
import { ensureHandleIsFree, handle } from "./handle";

export const signOut = publicAction("Failed to sign out", [], async () => {
  await deleteSessions();
});

export const checkHandle = publicAction(
  "Failed to check the handle",
  [handle, id.optional()],
  async (_viewer, wanted, userId) => ensureHandleIsFree(wanted, userId),
);

/** The last step of signing up: an account only exists once it has a handle. */
export const completeOnboarding = publicAction(
  "Failed to complete onboarding",
  [handle],
  async (viewer, wanted) => {
    ensure(!viewer?.isBanned, "Unauthorized");
    const fresh = viewer ? null : await getOnboardingSession();
    ensure(viewer || fresh, "Unauthorized");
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
    await deleteSessions();
    await createSession(user.id);
    await claimPending(user);
    forgetViewer(user.id);
    await auditLog(user.id, viewer ? "update" : "create", "user", user.id, {
      action: "onboarding",
      handle: wanted,
    });
    refreshPages();
  },
);

const profileInput = z
  .object({
    handle,
    preferredName: z.string().trim().max(50),
    bio: z.string().trim().max(1000),
    socialLinks: z.record(z.string().max(50), z.string().trim().max(300)),
  })
  .partial();
export type ProfileInput = z.input<typeof profileInput>;

export const updateProfile = userAction(
  "Failed to update profile",
  [id, profileInput],
  async (viewer, userId, input) => {
    ensure(viewer.id === userId || viewer.isGlobalAdmin, "Forbidden");
    if (input.handle) await ensureHandleIsFree(input.handle, userId);
    await db
      .update(users)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(users.id, userId));
    forgetViewer(userId);
    await auditLog(viewer.id, "update", "user", userId, {
      changes: Object.keys(input),
    });
    refreshPages();
  },
);

/** Deleting wipes a ban, so banned people can't. `userAction` sees to that. */
export const deleteAccount = userAction(
  "Failed to delete account",
  [],
  async (viewer) => {
    ensure(
      await deleteUserContent(viewer.id),
      "Some files could not be removed from storage, so your account is still there. Please try again.",
    );
    await auditLog(viewer.id, "delete", "user", viewer.id, {
      action: "self_delete",
    });
    await deleteSessions();
    (await cookies()).set("account_deleted", "true", {
      path: "/",
      maxAge: 60,
      httpOnly: true,
      sameSite: "lax",
    });
  },
);
