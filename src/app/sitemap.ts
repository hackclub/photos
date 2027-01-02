import { and, desc, eq, inArray, isNull, like, ne, or } from "drizzle-orm";
import type { MetadataRoute } from "next";
import { APP_URL } from "@/lib/constants";
import { db } from "@/server/db";
import { events, media, series } from "@/server/db/schema";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [publicSeries, publicEvents] = await Promise.all([
    db.query.series.findMany({
      where: eq(series.visibility, "public"),
      columns: { slug: true, updatedAt: true },
    }),
    db.query.events.findMany({
      where: eq(events.visibility, "public"),
      columns: { id: true, slug: true, updatedAt: true },
    }),
  ]);

  const publicEventIds = publicEvents.map((e) => e.id);
  const imagesByEvent = new Map<string, string[]>();

  // Include representative public, non-pending-blur images per event so Google
  // Images indexes real photos without exceeding sitemap limits.
  if (publicEventIds.length > 0) {
    const publicPhotos = await db
      .select({
        id: media.id,
        eventId: media.eventId,
      })
      .from(media)
      .where(
        and(
          inArray(media.eventId, publicEventIds),
          like(media.mimeType, "image/%"),
          or(isNull(media.blurStatus), ne(media.blurStatus, "pending")),
        ),
      )
      .orderBy(desc(media.uploadedAt))
      .limit(2000);

    for (const photo of publicPhotos) {
      const list = imagesByEvent.get(photo.eventId) ?? [];
      if (list.length < 25) {
        list.push(`${APP_URL}/media/${photo.id}?variant=thumbnail&size=md`);
        imagesByEvent.set(photo.eventId, list);
      }
    }
  }

  return [
    {
      url: `${APP_URL}/`,
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${APP_URL}/albums`,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${APP_URL}/map`,
      changeFrequency: "weekly",
      priority: 0.7,
    },
    ...publicSeries.map((folder) => ({
      url: `${APP_URL}/series/${encodeURIComponent(folder.slug)}`,
      lastModified: folder.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
    ...publicEvents.map((event) => {
      const images = imagesByEvent.get(event.id);
      return {
        url: `${APP_URL}/events/${encodeURIComponent(event.slug)}`,
        lastModified: event.updatedAt,
        changeFrequency: "weekly" as const,
        priority: 0.8,
        ...(images && images.length > 0 ? { images } : {}),
      };
    }),
  ];
}
