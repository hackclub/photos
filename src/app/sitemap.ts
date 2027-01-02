import { eq } from "drizzle-orm";
import type { MetadataRoute } from "next";
import { latestPhotosByEvent } from "@/features/albums/queries";
import { APP_URL } from "@/lib/constants";
import { mediaThumbnailUrl } from "@/lib/media-urls";
import { db } from "@/server/db";
import { events, series } from "@/server/db/schema";

export const dynamic = "force-dynamic";

const PHOTOS_PER_ALBUM = 25;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const columns = { id: true, slug: true, updatedAt: true } as const;
  const [folders, albums] = await Promise.all([
    db.query.series.findMany({
      where: eq(series.visibility, "public"),
      columns,
    }),
    db.query.events.findMany({
      where: eq(events.visibility, "public"),
      columns,
    }),
  ]);
  const photos = await latestPhotosByEvent(
    albums.map((album) => album.id),
    PHOTOS_PER_ALBUM,
  );
  return [
    { url: `${APP_URL}/`, changeFrequency: "daily", priority: 1 },
    { url: `${APP_URL}/events`, changeFrequency: "daily", priority: 0.9 },
    { url: `${APP_URL}/map`, changeFrequency: "weekly", priority: 0.7 },
    ...folders.map((folder) => ({
      url: `${APP_URL}/series/${folder.slug}`,
      lastModified: folder.updatedAt,
    })),
    ...albums.map((album) => ({
      url: `${APP_URL}/events/${album.slug}`,
      lastModified: album.updatedAt,
      images: photos
        .get(album.id)
        ?.map(({ id }) => `${APP_URL}${mediaThumbnailUrl(id ?? "", "md")}`),
    })),
  ];
}
