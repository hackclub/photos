import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { authorizeUrl } from "@/server/auth/hack-club";
import {
  createOAuthState,
  createSession,
  safeCallbackUrl,
} from "@/server/auth/session";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";
import { publicRoute } from "@/server/http";

/** Signs in as the seeded admin, so nobody needs OAuth keys to run this. */
const canSkipLogin =
  process.env.DEV_LOGIN === "true" && process.env.NODE_ENV !== "production";

export const GET = publicRoute("Starting a sign-in", async ({ request }) => {
  const callbackUrl = request.nextUrl.searchParams.get("callbackUrl");
  const admin =
    canSkipLogin &&
    (await db.query.users.findFirst({
      where: eq(users.hackclubId, "dev-admin"),
      columns: { id: true },
    }));
  if (admin) {
    await createSession(admin.id);
    redirect(safeCallbackUrl(callbackUrl));
  }
  redirect(authorizeUrl(await createOAuthState(callbackUrl)));
});
