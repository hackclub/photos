import type { MetadataRoute } from "next";
import { APP_URL } from "@/lib/constants";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/events/", "/series/", "/map", "/llms.txt"],
        disallow: [
          "/admin",
          "/api/",
          "/auth/",
          "/developer",
          "/face-capture",
          "/my-photos",
          "/settings",
          "/share/",
          "/users/",
        ],
      },
    ],
    sitemap: `${APP_URL}/sitemap.xml`,
    host: APP_URL,
  };
}
