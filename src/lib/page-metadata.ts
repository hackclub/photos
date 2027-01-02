import type { Metadata } from "next";
import { OG_PAGES, OG_VERSION, type OgPage } from "./og-pages";

const SITE = "Hack Club Photos";

/** Title, description and preview picture. Paths start from the site's address. */
export function createOgMetadata({
  title,
  description,
  path,
  image,
  imageAlt = title,
  type = "website",
}: {
  title: string;
  description: string;
  path: string;
  /** Path of a card under /api/og. */
  image: string;
  imageAlt?: string;
  type?: "website" | "profile";
}): Metadata {
  const url = `/api/og${image}?v=${OG_VERSION}`;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      title,
      description,
      type,
      url: path,
      images: [{ url, width: 1200, height: 630, alt: imageAlt }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [url],
    },
  };
}

export function createPageOgMetadata(page: OgPage): Metadata {
  const definition = OG_PAGES[page];
  const { title, description, path } = definition;
  return {
    ...createOgMetadata({
      title: page === "private" ? title : `${title} | ${SITE}`,
      description,
      path,
      image: `/${page}.png`,
      imageAlt: title,
    }),
    ...("noIndex" in definition && {
      robots: { index: false, follow: false },
    }),
  };
}
