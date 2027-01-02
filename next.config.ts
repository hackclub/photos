import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";
/** Local storage is plain http, and React's dev tools need eval. */
const localHttp = isDev ? " http://localhost:* http://127.0.0.1:*" : "";
const devEval = isDev ? " 'unsafe-eval'" : "";

const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${devEval}`,
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' blob: data: https:${localHttp}`,
  `media-src 'self' blob: data: https:${localHttp}`,
  "font-src 'self' data:",
  `connect-src 'self' https:${localHttp}`,
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
].join("; ");

const FOREVER = "public, max-age=31536000, immutable";
const A_DAY = "public, max-age=86400, stale-while-revalidate=604800";

const AN_HOUR = "public, s-maxage=3600, stale-while-revalidate=86400";

const cached = (source: string, value: string) => ({
  source,
  headers: [{ key: "Cache-Control", value }],
});

/** Files that are read while running, which the build can't see. */
const mediaInfo = ["./node_modules/mediainfo.js/dist/MediaInfoModule.wasm"];

const nextConfig: NextConfig = {
  output: process.env.VERCEL ? undefined : "standalone",
  reactCompiler: true,
  poweredByHeader: false,
  serverExternalPackages: ["mediainfo.js"],
  allowedDevOrigins: process.env.NEXT_ALLOWED_DEV_ORIGINS?.split(",").map(
    (origin) => origin.trim(),
  ),
  outputFileTracingIncludes: {
    "/api/upload/finalize": mediaInfo,
    "/api/v1/media": mediaInfo,
    "/admin/storage": mediaInfo,
    "/api/og/[[...path]]": ["./public/brand/wordmark.png", "./assets/og/*.ttf"],
  },
  experimental: {
    // Banners are sent to server actions.
    serverActions: { bodySizeLimit: "12mb" },
    // Going back to a tab you just had open is instant.
    staleTimes: { dynamic: 30 },
  },
  redirects: async () => [
    {
      source: "/privacy",
      destination: "https://hackclub.com/privacy-and-terms",
      permanent: true,
    },
    {
      source: "/imprint",
      destination: "https://hackclub.com/imprint",
      permanent: true,
    },
  ],
  headers: async () => [
    // Numbered files: a new version gets a new name.
    cached("/fonts/:path*", FOREVER),
    cached("/mediapipe/:path*", A_DAY),
    cached("/brand/:path*", A_DAY),
    cached("/(sitemap.xml|llms.txt)", AN_HOUR),
    {
      source: "/face-capture/:path*",
      headers: [
        { key: "Cache-Control", value: "no-store" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "Permissions-Policy", value: "camera=(self)" },
      ],
    },
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Content-Security-Policy", value: contentSecurityPolicy },
      ],
    },
  ],
};

export default nextConfig;
