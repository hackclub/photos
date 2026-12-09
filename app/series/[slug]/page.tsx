import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { getLibraryPage } from "@/app/actions/library";
import { getAlbumsAndFolders } from "@/lib/albums";
import { getSession } from "@/lib/auth";
import { APP_URL } from "@/lib/constants";
import { db } from "@/lib/db";
import { media, series } from "@/lib/db/schema";
import { pickAutoBanner } from "@/lib/media/auto-banner";
import { getAssetProxyUrl } from "@/lib/media/s3";
import { createOgMetadata, createPageOgMetadata } from "@/lib/metadata";
import { can, getUserContext } from "@/lib/policy";

import SeriesDetailClient from "./SeriesDetailClient";
export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{
    slug: string;
  }>;
  searchParams: Promise<{
    photo?: string;
  }>;
}) {
  const { slug } = await params;
  const { photo } = await searchParams;
  const session = await getSession();
  const ctx = await getUserContext(session?.id);
  const seriesData = await db.query.series.findFirst({
    where: eq(series.slug, slug),
    with: {
      events: true,
    },
  });
  if (!seriesData || !(await can(ctx, "view", "series", seriesData))) {
    return {
      title: "Series Not Found",
    };
  }
  if (seriesData.visibility !== "public")
    return createPageOgMetadata("private");
  const title = `${seriesData.name} | Hack Club Photos`;
  const description =
    seriesData.description || `Photo series: ${seriesData.name}`;
  if (photo) {
    const photoMedia = await db.query.media.findFirst({
      where: eq(media.id, photo),
      with: { event: { columns: { visibility: true } } },
    });
    const eventIds = new Set(seriesData.events.map((event) => event.id));
    if (
      photoMedia &&
      photoMedia.blurStatus !== "pending" &&
      photoMedia.event.visibility === "public" &&
      eventIds.has(photoMedia.eventId) &&
      (await can(ctx, "view", "media", photoMedia))
    ) {
      const imagePath = `/api/og/photo/${photoMedia.id}.png`;
      return createOgMetadata({
        title: `${photoMedia.caption || photoMedia.filename} | ${seriesData.name}`,
        description,
        path: `/series/${slug}?photo=${photo}`,
        imagePath: new URL(imagePath, APP_URL).toString(),
        imageAlt: photoMedia.caption || photoMedia.filename,
      });
    }
  }
  return createOgMetadata({
    title,
    description,
    path: `/series/${slug}`,
    imagePath: new URL(
      `/api/og/series/${encodeURIComponent(slug)}.png`,
      APP_URL,
    ).toString(),
    imageAlt: seriesData.name,
  });
}
export default async function SeriesDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{
    slug: string;
  }>;
  searchParams: Promise<{
    photo?: string;
  }>;
}) {
  const session = await getSession();
  const ctx = await getUserContext(session?.id);
  const { slug } = await params;
  const { photo: photoId } = await searchParams;
  const seriesData = await db.query.series.findFirst({
    where: eq(series.slug, slug),
  });
  if (!seriesData || !(await can(ctx, "view", "series", seriesData))) {
    notFound();
  }
  const canEdit = await can(ctx, "manage", "series", seriesData.id);
  const [{ albums }, page] = await Promise.all([
    getAlbumsAndFolders(),
    getLibraryPage({ scope: { kind: "series", seriesId: seriesData.id } }),
  ]);
  return (
    <SeriesDetailClient
      series={{
        id: seriesData.id,
        name: seriesData.name,
        description: seriesData.description,
        visibility: seriesData.visibility,
        bannerUrl: seriesData.bannerS3Key
          ? getAssetProxyUrl("series-banner", seriesData.id)
          : await pickAutoBanner(
              albums
                .filter((album) => album.folder?.slug === seriesData.slug)
                .map((album) => album.id),
            ),
      }}
      albums={albums.filter((album) => album.folder?.slug === seriesData.slug)}
      canEdit={canEdit}
      viewer={
        session ? { id: session.id, isAdmin: session.isGlobalAdmin } : null
      }
      initialItems={page.items}
      initialCursor={page.nextCursor}
      initialPhotoId={photoId}
    />
  );
}
