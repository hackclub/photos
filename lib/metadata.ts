import type { Metadata } from "next";
import { APP_URL } from "@/lib/constants";
import { OG_PAGES, OG_VERSION, type OgPage } from "@/lib/og-pages";

export function absoluteAppUrl(path: string) {
  return new URL(path, APP_URL).toString();
}

export function createOgMetadata({
  title,
  description,
  path,
  imagePath,
  imageAlt,
  type = "website",
  imageWidth = 1200,
  imageHeight = 630,
}: {
  title: string;
  description: string;
  path: string;
  imagePath: string;
  imageAlt?: string;
  type?: "website" | "article" | "profile";
  imageWidth?: number;
  imageHeight?: number;
}): Metadata {
  const url = absoluteAppUrl(path);
  const image = new URL(imagePath, APP_URL);
  if (image.pathname.startsWith("/api/og"))
    image.searchParams.set("v", OG_VERSION);
  const imageUrl = image.toString();

  return {
    title,
    description,
    alternates: {
      canonical: url,
    },
    openGraph: {
      title,
      description,
      type,
      url,
      images: [
        {
          url: imageUrl,
          width: imageWidth,
          height: imageHeight,
          alt: imageAlt ?? title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [imageUrl],
    },
  };
}

export function createPageOgMetadata(page: OgPage): Metadata {
  const definition = OG_PAGES[page];
  return {
    ...createOgMetadata({
      title:
        page === "private"
          ? definition.title
          : `${definition.title} | Hack Club Photos`,
      description: definition.description,
      path: definition.path,
      imagePath: `/api/og/${page}.png`,
      imageAlt: definition.title,
    }),
    ...("noIndex" in definition
      ? { robots: { index: false, follow: false } }
      : {}),
  };
}
