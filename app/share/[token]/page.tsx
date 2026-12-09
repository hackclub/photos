import { IconDownload } from "@tabler/icons-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSharedMedia } from "@/app/actions/sharing";
import { buttonClass } from "@/components/ui/button-class";
import { resolveMediaDate } from "@/lib/media/exif";
import { createOgMetadata } from "@/lib/metadata";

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
      title: "Shared Photo Not Found",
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
  if (!result.success || !result.link || !result.link.media) {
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
  const meta = [media.uploadedBy.name, media.event?.name, date]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-black text-ink">
      <header className="flex items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <h1 className="truncate text-sm font-medium text-ink">{title}</h1>
          <p className="truncate text-xs text-ink-2">{meta}</p>
          <p className="mt-1 text-xs text-ink-2">
            Shared with you by {sharerName}
          </p>
        </div>
        <a href={rawUrl} download className={buttonClass("secondary", "md")}>
          <IconDownload size={16} stroke={1.75} />
          Download
        </a>
      </header>

      <main className="flex min-h-0 flex-1 items-center justify-center px-2 pb-4 sm:px-6">
        {media.mimeType.startsWith("video/") ? (
          <video
            src={rawUrl}
            controls
            autoPlay
            loop
            playsInline
            className="max-h-full max-w-full object-contain"
          >
            <track kind="captions" />
          </video>
        ) : (
          // biome-ignore lint/performance/noImgElement: streamed original from the raw route
          <img
            src={rawUrl}
            alt={media.caption || media.filename}
            className="max-h-full max-w-full object-contain"
          />
        )}
      </main>
    </div>
  );
}
