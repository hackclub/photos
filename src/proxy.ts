import { jwtVerify } from "jose";
import { type NextRequest, NextResponse } from "next/server";
import { authSecret } from "@/server/auth/secret";

const secret = new TextEncoder().encode(authSecret);

const SIGNED_IN_ONLY = /^\/(admin|developer|settings|users)(\/|$)/;
const READS = ["GET", "HEAD", "OPTIONS"];

/** Chat apps and search engines that make link previews. They never sign in. */
const PREVIEW_BOT =
  /bot|crawler|spider|slack-imgproxy|facebookexternalhit|whatsapp|telegram|skypeuripreview|embedly|pinterest|mastodon|iframely|vkshare|quora link preview|google-inspectiontool/i;

/**
 * SameSite=Lax lets other *.hackclub.com pages send your cookie, so ask the
 * browser where a request comes from. Scripts and Slack send neither header.
 */
function isFromElsewhere({ headers }: NextRequest) {
  // Pages with no-referrer send "Origin: null", so this one goes first.
  const site = headers.get("sec-fetch-site");
  if (site) return site !== "same-origin" && site !== "none";
  const origin = headers.get("origin");
  return Boolean(origin && URL.parse(origin)?.host !== headers.get("host"));
}

/** A quick look at the cookie. Pages check the account itself. */
async function hasSession(request: NextRequest) {
  const token = request.cookies.get("session")?.value;
  if (!token) return false;
  const verified = await jwtVerify(token, secret).catch(() => null);
  return Boolean(verified?.payload.user);
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (
    !READS.includes(request.method) &&
    request.cookies.has("session") &&
    isFromElsewhere(request)
  ) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  // Profiles need a login, but their link preview must not.
  const agent = request.headers.get("user-agent") ?? "";
  if (pathname.startsWith("/users/") && PREVIEW_BOT.test(agent)) {
    return NextResponse.rewrite(new URL(`/preview${pathname}`, request.url));
  }

  if (SIGNED_IN_ONLY.test(pathname) && !(await hasSession(request))) {
    const signIn = new URL("/auth/signin", request.url);
    signIn.searchParams.set("callbackUrl", pathname + search);
    return NextResponse.redirect(signIn);
  }
}

export const config = {
  matcher: [
    "/admin/:path*",
    "/api/:path*",
    "/developer/:path*",
    "/settings/:path*",
    "/users/:path*",
  ],
};
