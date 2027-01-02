import type { MetadataRoute } from "next";
import { APP_URL } from "@/lib/constants";

const PRIVATE = [
  "/admin",
  "/api/",
  "/auth/",
  "/developer",
  "/face-capture",
  "/my-photos",
  "/settings",
  "/share/",
  "/users/",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: ["/", "/api/og"], disallow: PRIVATE },
    sitemap: `${APP_URL}/sitemap.xml`,
  };
}
