import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getUserDisplayName, toPublicUser } from "@/lib/user-display";
import { getOnboardingSession, getSession } from "@/server/auth/session";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";
export async function GET() {
  const session = await getSession();
  if (session) {
    const user = await db.query.users.findFirst({
      where: eq(users.id, session.id),
      columns: {
        isBanned: true,
        slackId: true,
        handle: true,
        preferredName: true,
        isGlobalAdmin: true,
      },
      with: {
        seriesAdminRoles: { limit: 1 },
        eventAdminRoles: { limit: 1 },
      },
    });
    if (user) {
      const hasAdminAccess =
        user.isGlobalAdmin ||
        user.seriesAdminRoles.length > 0 ||
        user.eventAdminRoles.length > 0;
      const res = NextResponse.json({
        user: {
          ...toPublicUser({ ...session, ...user }),
          email: session.email,
          hackclubId: session.hackclubId,
          isGlobalAdmin: user.isGlobalAdmin,
          isBanned: user.isBanned,
          slackId: user.slackId,
          hasAdminAccess,
        },
      });
      res.headers.set("Cache-Control", "no-store");
      res.headers.set("Pragma", "no-cache");
      res.headers.set("X-Content-Type-Options", "nosniff");
      res.headers.set("Vary", "Cookie, Authorization");
      return res;
    }
  }
  const onboardingSession = await getOnboardingSession();
  if (onboardingSession) {
    const res = NextResponse.json({
      onboardingUser: {
        hackclubId: onboardingSession.hackclubId,
        email: onboardingSession.email,
        slackId: onboardingSession.slackId,
        verificationStatus: onboardingSession.verificationStatus,
        name: getUserDisplayName(),
      },
    });
    res.headers.set("Cache-Control", "no-store");
    res.headers.set("Pragma", "no-cache");
    res.headers.set("X-Content-Type-Options", "nosniff");
    res.headers.set("Vary", "Cookie, Authorization");
    return res;
  }
  const res = NextResponse.json({ user: session });
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("Pragma", "no-cache");
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Vary", "Cookie, Authorization");
  return res;
}
