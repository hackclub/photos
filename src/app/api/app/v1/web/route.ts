import { redirect } from "next/navigation";
import { readAppToken } from "@/server/auth/app-session";
import { createSession, safeCallbackUrl } from "@/server/auth/session";
import { ensure } from "@/server/errors";
import { userRoute } from "@/server/http";

/** Opens a page of the website in the app, signed in. That's how admin works. */
export const GET = userRoute("Opening the web", async ({ request, viewer }) => {
  ensure(readAppToken(request.headers), "Unauthorized", 401);
  await createSession(viewer.id);
  redirect(safeCallbackUrl(request.nextUrl.searchParams.get("to")));
});
