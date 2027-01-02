import { eq } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { toPublicUser } from "@/lib/user-display";
import {
  createOAuthState,
  createSession,
  normalizeCallbackUrl,
} from "@/server/auth/session";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";

// Local development only: DEV_LOGIN=true signs in as the seeded admin
// (scripts/seed-dev.mjs) without going through Hack Club Auth.
async function devLogin(request: NextRequest) {
  const admin = await db.query.users.findFirst({
    where: eq(users.hackclubId, "dev-admin"),
  });
  if (!admin) return null;
  await createSession({
    ...toPublicUser(admin),
    id: admin.id,
    email: admin.email,
    hackclubId: admin.hackclubId,
    isGlobalAdmin: admin.isGlobalAdmin,
    isBanned: admin.isBanned,
    slackId: admin.slackId,
  });
  const callbackUrl = normalizeCallbackUrl(
    request.nextUrl.searchParams.get("callbackUrl"),
  );
  return NextResponse.redirect(
    new URL(callbackUrl, process.env.NEXTAUTH_URL ?? request.nextUrl.origin),
  );
}

export async function GET(request: NextRequest) {
  if (
    process.env.DEV_LOGIN === "true" &&
    process.env.NODE_ENV !== "production"
  ) {
    const response = await devLogin(request);
    if (response) return response;
  }

  const searchParams = request.nextUrl.searchParams;
  const state = await createOAuthState(searchParams.get("callbackUrl"));
  const params = new URLSearchParams({
    client_id: process.env.HACKCLUB_CLIENT_ID!,
    redirect_uri: `${process.env.NEXTAUTH_URL}/api/auth/callback`,
    response_type: "code",
    scope: "email name slack_id verification_status",
    state,
  });
  const authUrl = `https://account.hackclub.com/oauth/authorize?${params.toString()}`;
  return NextResponse.redirect(authUrl);
}
