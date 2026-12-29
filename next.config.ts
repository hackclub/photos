import type { NextConfig } from "next";

// Local S3 (MinIO/S3Mock) is plain http; only allow it outside production.
const localHttp =
  process.env.NODE_ENV === "production"
    ? ""
    : " http://localhost:* http://127.0.0.1:*";

const nextConfig: NextConfig = {
  ...(process.env.VERCEL ? {} : { output: "standalone" }),
  serverExternalPackages: ["mediainfo.js"],
  allowedDevOrigins: [
    "192.168.0.32",
    ...(process.env.NEXT_ALLOWED_DEV_ORIGINS?.split(",")
      .map((origin) => origin.trim())
      .filter(Boolean) ?? []),
  ],
  outputFileTracingIncludes: {
    "/api/v1/upload": ["./node_modules/mediainfo.js/dist/MediaInfoModule.wasm"],
    "/api/cron/repair-exif": [
      "./node_modules/mediainfo.js/dist/MediaInfoModule.wasm",
    ],
    "/api/og": ["./public/brand/wordmark.png", "./assets/og/*.ttf"],
    "/api/og/**": ["./public/brand/wordmark.png", "./assets/og/*.ttf"],
  },
  reactCompiler: true,
  images: {
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 31536000,
    deviceSizes: [640, 828, 1200, 1600],
    imageSizes: [96, 128, 192, 256, 384],
    localPatterns: [
      {
        pathname: "/hackclub-icon.png",
      },
      {
        pathname: "/lost.png",
      },
      {
        pathname: "/media/**",
      },
      {
        pathname: "/assets/**",
      },
      {
        pathname: "/api/v1/download/**",
      },
      {
        pathname: "/api/v1/view/**",
      },
      {
        pathname: "/media/**",
        search: "?t=*",
      },
    ],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.r2.cloudflarestorage.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "**.amazonaws.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "**.storage.impossibleapi.net",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "**.hel1.your-objectstorage.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "www.gravatar.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "cachet.dunkirk.sh",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "api.dicebear.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "cdn.hackclub.com",
        pathname: "/**",
      },
    ],
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "12mb",
    },
    // Going back to a tab you just had open is instant.
    staleTimes: { dynamic: 30 },
  },
  async redirects() {
    return [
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
    ];
  },
  async headers() {
    return [
      {
        source: "/mediapipe/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, stale-while-revalidate=604800",
          },
        ],
      },
      {
        // Numbered files: a new version gets a new name.
        source: "/fonts/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        source: "/brand/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, stale-while-revalidate=604800",
          },
        ],
      },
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
          {
            key: "Content-Security-Policy",
            value:
              "default-src 'self'; script-src 'self' 'unsafe-eval' 'unsafe-inline'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https:" +
              localHttp +
              "; media-src 'self' blob: data: https:" +
              localHttp +
              "; font-src 'self' data:; connect-src 'self' https:" +
              localHttp +
              "; frame-ancestors 'self'; object-src 'none'; base-uri 'self';",
          },
        ],
      },
    ];
  },
};
export default nextConfig;
