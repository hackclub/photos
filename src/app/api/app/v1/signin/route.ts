import { redirect } from "next/navigation";
import { appCode, challenge } from "@/features/app/sign-in";
import { findDevAdmin } from "@/server/auth/dev-login";
import { authorizeUrl } from "@/server/auth/hack-club";
import { createOAuthState } from "@/server/auth/session";
import { ensure } from "@/server/errors";
import { publicRoute } from "@/server/http";

export const GET = publicRoute("Starting an app sign-in", async (input) => {
  const sent = input.request.nextUrl.searchParams.get("challenge");
  const parsed = challenge.safeParse(sent);
  ensure(parsed.success, "Invalid request");
  const admin = await findDevAdmin();
  if (admin) {
    redirect(await appCode({ challenge: parsed.data, userId: admin.id }));
  }
  redirect(authorizeUrl(await createOAuthState(null, parsed.data)));
});
