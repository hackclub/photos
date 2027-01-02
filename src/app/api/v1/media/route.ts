import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { unauthorizedResponse, validateApiKey } from "@/server/auth/api-key";
import { APP_URL } from "@/lib/constants";
import { db } from "@/server/db";
import { events, media } from "@/server/db/schema";
import { logger } from "@/server/logger";
import { validCoordinates } from "@/lib/metadata-quality";
import { withoutLocation } from "@/lib/without-location";
export async function GET(req: NextRequest) {
  const auth = await validateApiKey();
  if (!auth) {
    return unauthorizedResponse();
  }
  const searchParams = req.nextUrl.searchParams;
  const isRandom = searchParams.get("random") === "true";
  const eventSlug = searchParams.get("event");
  const page = Math.max(parseInt(searchParams.get("page") || "1", 10), 1);
  const limitParam = parseInt(searchParams.get("limit") || "20", 10);
  const countParam = parseInt(searchParams.get("count") || "1", 10);
  const limit = isRandom
    ? Math.min(Math.max(countParam, 1), 100)
    : Math.min(Math.max(limitParam, 1), 100);
  const offset = (page - 1) * limit;
  try {
    const conditions = auth.isAdminApiKey
      ? []
      : [eq(events.visibility, "public"), isNull(media.blurStatus)];
    if (eventSlug) {
      conditions.push(eq(events.slug, eventSlug));
    }
    const baseQuery = db
      .select({
        id: media.id,
        s3Key: media.s3Key,
        thumbnailS3Key: media.thumbnailS3Key,
        width: media.width,
        height: media.height,
        caption: media.caption,
        fileSize: media.fileSize,
        latitude: media.latitude,
        longitude: media.longitude,
        exifData: media.exifData,
        metadata: media.metadata,
        takenAt: media.takenAt,
        uploadedAt: media.uploadedAt,
        eventId: media.eventId,
        eventName: events.name,
        mimeType: media.mimeType,
      })
      .from(media)
      .innerJoin(events, eq(media.eventId, events.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined);
    const mediaItems = await baseQuery
      .orderBy(isRandom ? sql`random()` : desc(media.uploadedAt))
      .limit(limit)
      .offset(isRandom ? 0 : offset);
    const mediaWithUrls = mediaItems.map((item) => {
      const downloadBaseUrl = `${APP_URL}/api/v1/download/${item.id}`;
      const displayUrl = `${downloadBaseUrl}?type=media`;
      return {
        id: item.id,
        url: displayUrl,
        thumbnailUrl: item.thumbnailS3Key
          ? `${downloadBaseUrl}?variant=thumbnail&type=media`
          : item.mimeType.startsWith("video/")
            ? null
            : displayUrl,
        width: item.width,
        height: item.height,
        caption: item.caption,
        fileSize: item.fileSize,
        location: validCoordinates(item.latitude, item.longitude)
          ? { latitude: item.latitude, longitude: item.longitude }
          : null,
        exif: auth.isAdminApiKey
          ? item.exifData
          : withoutLocation(item.exifData),
        // Upload bookkeeping: who sent it, with which key.
        ...(auth.isAdminApiKey ? { metadata: item.metadata } : {}),
        takenAt: item.takenAt,
        uploadedAt: item.uploadedAt,
        eventId: item.eventId,
        eventName: item.eventName,
        mimeType: item.mimeType,
      };
    });
    if (!isRandom) {
      return Response.json({
        data: mediaWithUrls,
        pagination: {
          page,
          limit,
        },
      });
    } else {
      return Response.json({
        data: mediaWithUrls,
        count: mediaWithUrls.length,
      });
    }
  } catch (error) {
    logger.error("Error fetching media:", error);
    return Response.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
