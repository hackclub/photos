import "server-only";
import { z } from "zod";
import { APP_SCHEME, challengeOf } from "@/server/auth/app-session";
import { decrypt, encrypt, onboardingToken } from "@/server/auth/session";
import type { SignIn } from "@/server/auth/sign-in";
import { ensure } from "@/server/errors";

/**
 * How a phone signs in. It opens `/signin?challenge=…` in a browser, where
 * Hack Club does its thing. That ends in a link back into the app with a code,
 * which is worth nothing without the secret the challenge was made from.
 */
const CODE_SECONDS = 120;
const link = (query: Record<string, string>) =>
  `${APP_SCHEME}://signed-in?${new URLSearchParams(query)}`;

type Code = { challenge: string; userId?: string; onboarding?: string };

export const refuseAppSignIn = (error: string) => link({ error });

export const appCode = async (code: Code) =>
  link({ code: await encrypt(code, CODE_SECONDS) });

export async function finishAppSignIn(result: SignIn, challenge: string) {
  switch (result.kind) {
    case "refused":
      return refuseAppSignIn(result.reason);
    case "moved":
      return link({ error: "moved", message: result.message });
    case "new":
      return appCode({
        challenge,
        onboarding: await onboardingToken(result.identity),
      });
    case "member":
      return result.user.isBanned
        ? refuseAppSignIn("banned")
        : appCode({ challenge, userId: result.user.id });
  }
}

export async function redeemAppCode(code: string, verifier: string) {
  const found = await decrypt<Code>(code);
  ensure(
    found?.challenge && found.challenge === challengeOf(verifier),
    "That took too long. Sign in again.",
    401,
  );
  return found;
}

export const challenge = z.string().regex(/^[\w-]{43}$/);
export const deviceName = z.string().trim().min(1).max(100).catch("iPhone");
