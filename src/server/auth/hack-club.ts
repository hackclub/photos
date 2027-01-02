import type { OnboardingUser } from "./session";

const AUTH_URL = "https://auth.hackclub.com";

export type Tokens = { accessToken: string; refreshToken?: string };

export const redirectUri = () =>
  `${process.env.NEXTAUTH_URL}/api/auth/callback`;

export const authorizeUrl = (state: string) =>
  `https://account.hackclub.com/oauth/authorize?${new URLSearchParams({
    client_id: process.env.HACKCLUB_CLIENT_ID ?? "",
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: "email name slack_id verification_status",
    state,
  })}`;

async function requestTokens(grant: Record<string, string>): Promise<Tokens> {
  const response = await fetch(`${AUTH_URL}/oauth/token`, {
    method: "POST",
    headers: { Accept: "application/json" },
    body: new URLSearchParams({
      client_id: process.env.HACKCLUB_CLIENT_ID ?? "",
      client_secret: process.env.HACKCLUB_CLIENT_SECRET ?? "",
      ...grant,
    }),
  });
  if (!response.ok) {
    throw new Error(`Hack Club refused the tokens: ${response.status}`);
  }
  const { access_token, refresh_token } = await response.json();
  return { accessToken: access_token, refreshToken: refresh_token };
}

export const exchangeCode = (code: string) =>
  requestTokens({
    code,
    grant_type: "authorization_code",
    redirect_uri: redirectUri(),
  });

export const refreshTokens = async (refreshToken: string): Promise<Tokens> => ({
  refreshToken,
  ...(await requestTokens({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  })),
});

/** Who the token belongs to. Null when it isn't good anymore. */
export async function fetchIdentity(
  tokens: Tokens,
): Promise<OnboardingUser | null> {
  const response = await fetch(`${AUTH_URL}/api/v1/me`, {
    headers: { Authorization: `Bearer ${tokens.accessToken}` },
  });
  if (response.status === 401) return null;
  if (!response.ok) {
    throw new Error(`Hack Club didn't say who this is: ${response.status}`);
  }
  const { identity } = await response.json();
  return {
    hackclubId: identity.id,
    email: identity.primary_email,
    slackId: identity.slack_id,
    verificationStatus: identity.verification_status,
    hcaAccessToken: tokens.accessToken,
    hcaRefreshToken: tokens.refreshToken,
  };
}
