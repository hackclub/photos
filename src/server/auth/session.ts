import { createHash } from "node:crypto";
import { EncryptJWT, jwtDecrypt, jwtVerify, SignJWT } from "jose";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { appSessionUserId, readAppToken } from "./app-session";
import { authSecret } from "./secret";

const WEEK = 60 * 60 * 24 * 7;
const signingKey = new TextEncoder().encode(authSecret);
const encryptionKey = createHash("sha256").update(authSecret).digest();

export type OnboardingUser = {
  hackclubId: string;
  email: string;
  slackId: string;
  verificationStatus: string;
  hcaAccessToken: string;
  hcaRefreshToken?: string;
};

async function setCookie(name: string, value: string, maxAge: number) {
  (await cookies()).set(name, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge,
  });
}

const sign = (payload: Record<string, unknown>, seconds: number) =>
  new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime(`${seconds}s`)
    .sign(signingKey);

/** The cookie only says who it is. What they may do is looked up every time. */
export async function createSession(userId: string) {
  await setCookie("session", await sign({ user: { id: userId } }, WEEK), WEEK);
}

export const getSessionUserId = cache(async (): Promise<string | null> => {
  const appToken = readAppToken(await headers());
  if (appToken) return appSessionUserId(appToken);
  const token = (await cookies()).get("session")?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify<{ user?: { id?: string } }>(
      token,
      signingKey,
      { algorithms: ["HS256"], requiredClaims: ["exp"] },
    );
    // The old mobile sign-in gave out year-long tokens. They're dead now.
    const left = (payload.exp ?? 0) - Date.now() / 1000;
    return left <= WEEK + 60 ? (payload.user?.id ?? null) : null;
  } catch {
    return null;
  }
});

/** Encrypted, because these can have Hack Club tokens in them. */
export const encrypt = (payload: Record<string, unknown>, seconds: number) =>
  new EncryptJWT(payload)
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setExpirationTime(`${seconds}s`)
    .encrypt(encryptionKey);

export async function decrypt<T>(token: string): Promise<Partial<T> | null> {
  try {
    return (await jwtDecrypt(token, encryptionKey)).payload as Partial<T>;
  } catch {
    return null;
  }
}

export const onboardingToken = (onboardingUser: OnboardingUser) =>
  encrypt({ onboardingUser }, 60 * 60);

export async function readOnboardingToken(token: string) {
  const found = await decrypt<{ onboardingUser: OnboardingUser }>(token);
  return found?.onboardingUser ?? null;
}

export async function createOnboardingSession(user: OnboardingUser) {
  await setCookie("onboarding_session", await onboardingToken(user), 60 * 60);
}

export async function getOnboardingSession(): Promise<OnboardingUser | null> {
  const token = (await cookies()).get("onboarding_session")?.value;
  return token ? readOnboardingToken(token) : null;
}

export async function deleteSessions() {
  const jar = await cookies();
  jar.delete("session");
  jar.delete("onboarding_session");
}

export function safeCallbackUrl(callbackUrl: unknown) {
  if (typeof callbackUrl !== "string") return "/";
  const url = URL.parse(callbackUrl, "http://here.invalid");
  if (url?.origin !== "http://here.invalid" || url.pathname.startsWith("//")) {
    return "/";
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

/** `app` is the challenge of a phone that's signing in. See `app-session.ts`. */
export async function createOAuthState(
  callbackUrl: string | null,
  app?: string,
) {
  const nonce = crypto.randomUUID();
  const token = await sign(
    { nonce, callbackUrl: safeCallbackUrl(callbackUrl), app },
    600,
  );
  await setCookie("oauth_state", token, 600);
  return nonce;
}

export async function consumeOAuthState(state: string | null) {
  const jar = await cookies();
  const token = jar.get("oauth_state")?.value;
  jar.delete("oauth_state");
  if (!state || !token) return null;
  try {
    const { payload } = await jwtVerify(token, signingKey);
    return payload.nonce === state
      ? {
          callbackUrl: safeCallbackUrl(payload.callbackUrl),
          app: typeof payload.app === "string" ? payload.app : null,
        }
      : null;
  } catch {
    return null;
  }
}
