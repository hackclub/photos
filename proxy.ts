import { jwtVerify } from "jose";
import { type NextRequest, NextResponse } from "next/server";

const nextAuthSecret = process.env.NEXTAUTH_SECRET;
const JWT_SECRET = new TextEncoder().encode(nextAuthSecret || "dev-insecure");

const AUTH_REQUIRED_PATHS = [
  "/admin",
  "/api/data-export",
  "/developer",
  "/settings",
  "/users",
];

// Chat apps and search engines that build link previews. They never sign in,
// so they would only ever see the sign-in page's preview.
const LINK_PREVIEW_BOT =
  /bot|crawler|spider|slackbot|slack-imgproxy|twitterbot|facebookexternalhit|facebot|discordbot|linkedinbot|whatsapp|telegram|skypeuripreview|embedly|pinterest|redditbot|mastodon|iframely|vkshare|quora link preview|applebot|google-inspectiontool/i;

const MEDIA_BYPASS_PATHS = ["/assets", "/media"];

function matchesPath(pathname: string, prefixes: string[]) {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function isApiPath(pathname: string) {
  return pathname.startsWith("/api/");
}

function redirectToSignin(request: NextRequest) {
  if (isApiPath(request.nextUrl.pathname)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = request.nextUrl.clone();
  const callbackUrl = `${request.nextUrl.pathname}${request.nextUrl.search}`;
  url.pathname = "/auth/signin";
  url.search = "";
  url.searchParams.set("callbackUrl", callbackUrl);
  return NextResponse.redirect(url);
}

/**
 * SameSite=Lax lets other *.hackclub.com pages send your cookie, so ask the
 * browser where a request comes from. Scripts and Slack send neither header.
 */
function fromElsewhere(request: NextRequest) {
  // Pages with no-referrer send "Origin: null", so this one goes first.
  const site = request.headers.get("sec-fetch-site");
  if (site) return site !== "same-origin" && site !== "none";
  const origin = request.headers.get("origin");
  return Boolean(
    origin && URL.parse(origin)?.host !== request.headers.get("host"),
  );
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (matchesPath(pathname, MEDIA_BYPASS_PATHS)) {
    return NextResponse.next();
  }

  // Profiles need a login, but their link preview must not: hand preview bots a
  // page that only carries the preview tags.
  if (
    matchesPath(pathname, ["/users"]) &&
    LINK_PREVIEW_BOT.test(request.headers.get("user-agent") ?? "")
  ) {
    const url = request.nextUrl.clone();
    url.pathname = `/preview${pathname}`;
    return NextResponse.rewrite(url);
  }

  if (
    !["GET", "HEAD", "OPTIONS"].includes(request.method) &&
    request.cookies.has("session") &&
    fromElsewhere(request)
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const needsAuth = matchesPath(pathname, AUTH_REQUIRED_PATHS);

  if (!needsAuth) {
    return NextResponse.next();
  }

  const token = request.cookies.get("session")?.value;
  if (!token) {
    return redirectToSignin(request);
  }

  try {
    const { payload } = await jwtVerify(token, JWT_SECRET);
    const session = payload.user as { id?: string } | undefined;

    if (!session) {
      return redirectToSignin(request);
    }

    return NextResponse.next();
  } catch (_error) {
    return redirectToSignin(request);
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
