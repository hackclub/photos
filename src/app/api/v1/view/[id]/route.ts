import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { getClientIpFromHeaders, getUserContext } from "@/server/auth/api-key";
import { db } from "@/server/db";
import { events, media, series } from "@/server/db/schema";
import { logger } from "@/server/logger";
import { getSignedOriginalUrl } from "@/server/media/storage";
import { can } from "@/server/auth/policy";
import { rateLimit } from "@/server/rate-limit";

export async function GET(
  req: NextRequest,
  {
    params,
  }: {
    params: Promise<{
      id: string;
    }>;
  },
) {
  const ip = getClientIpFromHeaders(req.headers, "anonymous");
  const rateLimitResult = await rateLimit(`view_v1:${ip}`, {
    limit: 200,
    window: 3600,
    failOpen: false,
  });

  if (!rateLimitResult.success) {
    return new Response("Rate limit exceeded", { status: 429 });
  }

  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return new Response("Not Found", { status: 404 });
  }
  const searchParams = req.nextUrl.searchParams;
  const variant = searchParams.get("variant") || "original";
  const type = searchParams.get("type") || "media";
  if (!["thumbnail", "original"].includes(variant)) {
    return new Response("Invalid variant", { status: 400 });
  }
  try {
    const { user } = await getUserContext();
    let s3Key: string | null = null;
    let _mimeType: string | null = null;
    if (type === "media") {
      const item = await db.query.media.findFirst({
        where: eq(media.id, id),
        with: {
          event: true,
        },
      });
      if (!item) {
        return new Response("Not Found", { status: 404 });
      }
      if (!(await can(user, "view", "media", item))) {
        return new Response("Forbidden", { status: 403 });
      }
      if (item.blurStatus === "pending") {
        return new Response(
          "This photo is currently under review. Come back later.",
          { status: 423 },
        );
      }
      _mimeType = item.mimeType;
      if (variant === "thumbnail" && item.thumbnailS3Key) {
        s3Key = item.thumbnailS3Key;
      } else if (variant === "original") {
        s3Key = item.s3Key;
      } else {
        s3Key = item.s3Key;
      }
    } else if (type === "event") {
      const event = await db.query.events.findFirst({
        where: eq(events.id, id),
      });
      if (!event?.bannerS3Key) {
        return new Response("Not Found", { status: 404 });
      }
      if (!(await can(user, "view", "event", event))) {
        return new Response("Forbidden", { status: 403 });
      }
      s3Key = event.bannerS3Key;
    } else if (type === "series") {
      const seriesItem = await db.query.series.findFirst({
        where: eq(series.id, id),
      });
      if (!seriesItem?.bannerS3Key) {
        return new Response("Not Found", { status: 404 });
      }
      if (!(await can(user, "view", "series", seriesItem))) {
        return new Response("Forbidden", { status: 403 });
      }
      s3Key = seriesItem.bannerS3Key;
    } else {
      return new Response("Invalid type", { status: 400 });
    }
    if (!s3Key) {
      return new Response("Not Found", { status: 404 });
    }
    if (type === "media") {
      const signedUrl = await getSignedOriginalUrl(s3Key, {
        contentType: _mimeType ?? undefined,
        disposition: "inline",
        expiresIn: 120,
        cacheControl: "private, max-age=120",
      });
      return new Response(null, {
        status: 307,
        headers: {
          Location: signedUrl,
          "Cache-Control": "private, no-store",
          "CDN-Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
        },
      });
    }
    if (type === "event") {
      return redirect(`/assets/event-banner/${id}`);
    } else if (type === "series") {
      return redirect(`/assets/series-banner/${id}`);
    }
    return new Response("Not Found", { status: 404 });
  } catch (error) {
    if (error instanceof Error && error.message === "NEXT_REDIRECT") {
      throw error;
    }
    logger.error("Error in view redirect:", error);
    return new Response("Internal Server Error", { status: 500 });
  }
}
