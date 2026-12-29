import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { getLibraryPage } from "@/app/actions/library";
import { getAlbumsAndFolders } from "@/lib/albums";
import { getSession } from "@/lib/auth";
import { APP_URL } from "@/lib/constants";
import { db } from "@/lib/db";
import { series } from "@/lib/db/schema";
import { getAssetProxyUrl } from "@/lib/media/s3";
import { createOgMetadata, createPageOgMetadata } from "@/lib/metadata";
import { photoOgMetadata } from "@/lib/og-metadata";
import { can, getUserContext } from "@/lib/policy";

import SeriesDetailClient from "./SeriesDetailClient";
export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ photo?: string }>;
}) {
  const { slug } = await params;
  const { photo } = await searchParams;
  const seriesData = await db.query.series.findFirst({
    where: eq(series.slug, slug),
    with: { events: { columns: { id: true } } },
  });
  if (!seriesData) return { title: "Series Not Found" };
  if (seriesData.visibility !== "public")
    return createPageOgMetadata("private");
  const description =
    seriesData.description || `Photo series: ${seriesData.name}`;
  const eventIds = new Set(seriesData.events.map((event) => event.id));
  const photoMetadata = await photoOgMetadata({
    photoId: photo,
    path: `/series/${slug}?photo=${photo}`,
    context: seriesData.name,
    description,
    accept: (item) => eventIds.has(item.eventId),
  });
  if (photoMetadata) {
    return seriesData.visibility === "public"
      ? photoMetadata
      : { ...photoMetadata, robots: { index: false, follow: false } };
  }
  const og = createOgMetadata({
    title: `${seriesData.name} | Hack Club Photos`,
    description,
    path: `/series/${slug}`,
    imagePath: new URL(
      `/api/og/series/${encodeURIComponent(slug)}.png`,
      APP_URL,
    ).toString(),
    imageAlt: seriesData.name,
  });
  return seriesData.visibility === "public"
    ? og
    : { ...og, robots: { index: false, follow: false } };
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
  const [canEdit, { albums }, page] = await Promise.all([
    can(ctx, "manage", "series", seriesData.id),
    getAlbumsAndFolders(),
    getLibraryPage({ scope: { kind: "series", seriesId: seriesData.id } }),
  ]);
  const jsonLd =
    seriesData.visibility === "public"
      ? {
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: seriesData.name,
          description:
            seriesData.description || `Photo series: ${seriesData.name}`,
          url: `${APP_URL}/series/${encodeURIComponent(seriesData.slug)}`,
          publisher: {
            "@type": "Organization",
            name: "Hack Club",
            url: "https://hackclub.com",
          },
        }
      : null;
  return (
    <>
      {jsonLd ? (
        <script
          type="application/ld+json"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: serialized structured data
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
          }}
        />
      ) : null}
      <SeriesDetailClient
        series={{
          id: seriesData.id,
          name: seriesData.name,
          description: seriesData.description,
          visibility: seriesData.visibility,
          slug: seriesData.slug,
          bannerUrl: seriesData.bannerS3Key
            ? getAssetProxyUrl("series-banner", seriesData.id)
            : null,
        }}
        albums={albums.filter(
          (album) => album.folder?.slug === seriesData.slug,
        )}
        canEdit={canEdit}
        viewer={
          session ? { id: session.id, isAdmin: session.isGlobalAdmin } : null
        }
        initialItems={page.items}
        initialCursor={page.nextCursor}
        initialPhotoId={photoId}
      />
    </>
  );
}
