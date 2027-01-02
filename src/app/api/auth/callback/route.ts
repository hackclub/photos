import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { finishAppSignIn, refuseAppSignIn } from "@/features/app/sign-in";
import {
  consumeOAuthState,
  createOnboardingSession,
  createSession,
  deleteSessions,
} from "@/server/auth/session";
import { resolveSignIn } from "@/server/auth/sign-in";
import { logger } from "@/server/logger";

const failed = (reason: string) =>
  `/auth/error?error=${encodeURIComponent(reason)}`;

async function finishSignIn(code: string, callbackUrl: string) {
  const result = await resolveSignIn(code);
  switch (result.kind) {
    case "refused":
      return failed(result.reason);
    case "moved":
      return `/auth/migrated?message=${encodeURIComponent(result.message)}`;
    case "new":
      await createOnboardingSession(result.identity);
      return "/onboarding";
    case "member":
      if (result.user.isBanned) return "/";
      await createSession(result.user.id);
      return result.user.handle ? callbackUrl : "/onboarding";
  }
}

export async function GET(request: NextRequest) {
  const search = request.nextUrl.searchParams;
  const state = await consumeOAuthState(search.get("state"));
  const code = search.get("code");
  const app = state?.app;
  const error =
    search.get("error") ??
    (code ? (state ? null : "invalid_state") : "no_code");
  const refuse = app ? refuseAppSignIn : failed;
  let next = refuse(error ?? "auth_failed");
  // Signing in on a phone leaves its browser as it was.
  if (!app) await deleteSessions();
  if (!error && code && state) {
    try {
      next = app
        ? await finishAppSignIn(await resolveSignIn(code), app)
        : await finishSignIn(code, state.callbackUrl);
    } catch (reason) {
      logger.error("Signing in failed", reason);
    }
  } else logger.warn(`Sign-in was refused: ${error}`);
  redirect(next);
}
