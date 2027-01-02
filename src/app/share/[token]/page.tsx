import { IconDownload } from "@tabler/icons-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSharedMedia } from "@/features/lightbox/sharing-actions";
import { Clip } from "@/features/lightbox/components/clip";
import { SharedPrint } from "@/features/lightbox/components/shared-print";
import { BrandWordmark } from "@/components/ui/brand-wordmark";
import { buttonClass } from "@/components/ui/button-class";
import { resolveMediaDate } from "@/server/media/exif";
import { createOgMetadata } from "@/lib/page-metadata";

export async function generateMetadata({
  params,
}: {
  params: Promise<{
    token: string;
  }>;
}): Promise<Metadata> {
  const { token } = await params;
  const result = await getSharedMedia(token);
  if (!result.success || !result.link?.media) {
    return {
      title: "This photo is gone",
    };
  }

  const { link } = result;
  const { media } = link;
  const title = media.caption || media.filename;
  const sharerName = link.createdBy.name || link.createdBy.handle || "someone";
  const description = `Shared by ${sharerName}${media.event ? ` from ${media.event.name}` : ""} on Hack Club Photos`;
  return {
    ...createOgMetadata({
      title: `${title} | Hack Club Photos`,
      description,
      type: "article",
      path: `/share/${token}`,
      imagePath: `/api/og/share/${encodeURIComponent(token)}.png`,
      imageAlt: title,
    }),
    robots: { index: false, follow: false },
  };
}

export default async function SharedMediaPage({
  params,
}: {
  params: Promise<{
    token: string;
  }>;
}) {
  const { token } = await params;
  const result = await getSharedMedia(token);
  if (!result.success || !result.link?.media) {
    notFound();
  }
  const { media } = result.link;
  const sharer = result.link.createdBy;
  const sharerName = sharer.name || sharer.handle || "a Hack Club member";
  const rawUrl = `/share/${token}/raw`;
  const title = media.caption || media.filename;
  const date = resolveMediaDate(
    media.exifData as Record<string, unknown> | null,
    media.uploadedAt,
  ).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
  const album = media.event;
  // Only public albums can be opened without knowing about them already.
  const open = album?.visibility === "public";
  return (
    <div className="fixed inset-0 z-[60] flex flex-col overflow-clip bg-canvas text-ink">
      <header className="flex shrink-0 items-center px-3 py-2 sm:px-4">
        <Link href="/" aria-label="Hack Club Photos, home">
          <BrandWordmark decorative className="w-[84px] sm:w-[96px]" />
        </Link>
      </header>

      <main className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 px-4 pb-[max(1.25rem,var(--safe-bottom))] sm:gap-7">
        {media.mimeType.startsWith("video/") ? (
          <Clip
            src={rawUrl}
            className="shared-print max-h-[calc(100dvh-17rem)] max-w-full rounded-xl shadow-2xl"
          >
            <track kind="captions" />
          </Clip>
        ) : (
          <SharedPrint
            src={rawUrl}
            alt={title}
            width={media.width}
            height={media.height}
          />
        )}
        <div className="animate-rise flex w-full max-w-xl flex-col items-center text-center [animation-delay:260ms]">
          <h1 className="lettering line-clamp-2 text-balance text-3xl leading-tight sm:text-4xl">
            {media.caption || `${sharerName} sent you this`}
          </h1>
          <p className="mt-1.5 text-pretty text-[15px] text-ink-2">
            {media.caption ? `${sharerName} sent you this. ` : null}
            {media.uploadedBy.id === sharer.id
              ? null
              : `Photo by ${media.uploadedBy.name}. `}
            {[album?.name, date].filter(Boolean).join(", ")}
          </p>
          <div className="mt-4 flex gap-2">
            <a href={rawUrl} download className={buttonClass("primary", "lg")}>
              <IconDownload size={20} stroke={2.75} />
              Download
            </a>
            {album && open ? (
              <Link
                href={`/events/${album.slug}`}
                className={buttonClass("secondary", "lg")}
              >
                See the album
              </Link>
            ) : null}
          </div>
        </div>
      </main>
    </div>
  );
}
