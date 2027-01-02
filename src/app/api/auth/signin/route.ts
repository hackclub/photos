import { redirect } from "next/navigation";
import { findDevAdmin } from "@/server/auth/dev-login";
import { authorizeUrl } from "@/server/auth/hack-club";
import {
  createOAuthState,
  createSession,
  safeCallbackUrl,
} from "@/server/auth/session";
import { publicRoute } from "@/server/http";

export const GET = publicRoute("Starting a sign-in", async ({ request }) => {
  const callbackUrl = request.nextUrl.searchParams.get("callbackUrl");
  const admin = await findDevAdmin();
  if (admin) {
    await createSession(admin.id);
    redirect(safeCallbackUrl(callbackUrl));
  }
  redirect(authorizeUrl(await createOAuthState(callbackUrl)));
});
