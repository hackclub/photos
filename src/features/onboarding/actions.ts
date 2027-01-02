"use server";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getUserDisplayName } from "@/lib/user-display";
import { auditLog } from "@/server/audit";
import { claimPendingAdminGrantsForUser } from "@/server/auth/pending-admins";
import { claimPendingOwnershipForUser } from "@/server/auth/pending-ownership";
import { getUserContext } from "@/server/auth/policy";
import {
  createSession,
  deleteOnboardingSession,
  getOnboardingSession,
  getSession,
} from "@/server/auth/session";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";
import { logger } from "@/server/logger";

export async function checkHandleAvailability(handle: string) {
  if (!handle || handle.length < 3 || handle.length > 20) {
    return {
      available: false,
      error: "Handle must be between 3 and 20 characters",
    };
  }
  const handleRegex = /^[a-zA-Z0-9_]+$/;
  if (!handleRegex.test(handle)) {
    return {
      available: false,
      error: "Handle can only contain letters, numbers, and underscores",
    };
  }
  try {
    const existingUser = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.handle, handle))
      .limit(1);
    if (existingUser.length > 0) {
      return { available: false, error: "Handle is already taken" };
    }
    return { available: true };
  } catch (error) {
    logger.error("Error checking handle availability:", error);
    return { available: false, error: "Internal server error" };
  }
}

export async function completeOnboarding(data: { handle: string }) {
  const session = await getSession();
  const onboardingSession = await getOnboardingSession();
  if (!session && !onboardingSession) {
    return { success: false, error: "Unauthorized" };
  }
  if (session) {
    const user = await getUserContext(session.id);
    if (user?.isBanned) {
      return { success: false, error: "Unauthorized" };
    }
  }
  const { handle } = data;
  const availability = await checkHandleAvailability(handle);
  if (!availability.available) {
    return {
      success: false,
      error: availability.error || "Handle is not available",
    };
  }
  try {
    if (session) {
      await db
        .update(users)
        .set({
          handle,
          preferredName: null,
          updatedAt: new Date(),
        })
        .where(eq(users.id, session.id));
      await auditLog(session.id, "update", "user", session.id, {
        action: "onboarding_update",
        handle,
      });
      await createSession({
        ...session,
        name: getUserDisplayName({ handle }),
        handle,
      });
      await claimPendingAdminGrantsForUser({
        id: session.id,
        slackId: session.slackId,
      });
      await claimPendingOwnershipForUser({
        id: session.id,
        hackclubId: session.hackclubId,
        slackId: session.slackId,
      });
    } else if (onboardingSession) {
      const existingUser = await db.query.users.findFirst({
        where: eq(users.hackclubId, onboardingSession.hackclubId),
      });
      if (existingUser) {
        await db
          .update(users)
          .set({
            handle,
            preferredName: null,
            updatedAt: new Date(),
          })
          .where(eq(users.id, existingUser.id));
        await createSession({
          id: existingUser.id,
          email: existingUser.email,
          name: getUserDisplayName({ handle }),
          handle,
          hackclubId: existingUser.hackclubId,
          isGlobalAdmin: existingUser.isGlobalAdmin,
          isBanned: existingUser.isBanned,
          slackId: existingUser.slackId,
        });
        await claimPendingAdminGrantsForUser({
          id: existingUser.id,
          slackId: existingUser.slackId,
        });
        await claimPendingOwnershipForUser({
          id: existingUser.id,
          hackclubId: existingUser.hackclubId,
          slackId: existingUser.slackId,
        });
      } else {
        const [newUser] = await db
          .insert(users)
          .values({
            hackclubId: onboardingSession.hackclubId,
            email: onboardingSession.email,
            name: getUserDisplayName({ handle }),
            preferredName: null,
            handle,
            slackId: onboardingSession.slackId,
            verificationStatus: onboardingSession.verificationStatus,
            hcaAccessToken: onboardingSession.hcaAccessToken,
            hcaRefreshToken: onboardingSession.hcaRefreshToken,
          })
          .returning();
        await auditLog(newUser.id, "create", "user", newUser.id, {
          action: "onboarding_create",
          handle,
        });
        await createSession({
          id: newUser.id,
          email: newUser.email,
          name: getUserDisplayName(newUser),
          handle: newUser.handle,
          hackclubId: newUser.hackclubId,
          isGlobalAdmin: newUser.isGlobalAdmin,
          isBanned: newUser.isBanned,
          slackId: newUser.slackId,
        });
        await claimPendingAdminGrantsForUser({
          id: newUser.id,
          slackId: newUser.slackId,
        });
        await claimPendingOwnershipForUser({
          id: newUser.id,
          hackclubId: newUser.hackclubId,
          slackId: newUser.slackId,
        });
      }
      await deleteOnboardingSession();
    }
    revalidatePath("/");
    return { success: true };
  } catch (error) {
    logger.error("Error completing onboarding:", error);
    return { success: false, error: "Failed to complete onboarding" };
  }
}
