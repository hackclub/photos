import { IconDownload } from "@tabler/icons-react";
import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";
import { BrandWordmark } from "@/components/ui/brand-wordmark";
import { ButtonAnchor, ButtonLink } from "@/components/ui/button";
import { Lost } from "@/components/ui/status-card";
import { Clip } from "@/features/lightbox/components/clip";
import { SharedPrint } from "@/features/lightbox/components/shared-print";
import { getSharedMedia } from "@/features/lightbox/queries";
import { createOgMetadata } from "@/lib/page-metadata";
import { getUserDisplayName } from "@/lib/user-display";

type Props = PageProps<"/share/[token]">;

const findShared = cache(getSharedMedia);
const longDay = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const shared = await findShared(token);
  if (!shared) return { title: "This photo is gone" };
  const { media, createdBy } = shared;
  const title = media.caption || media.filename;
  return {
    ...createOgMetadata({
      title: `${title} | Hack Club Photos`,
      description: `Shared by ${createdBy.name} from ${media.event.name} on Hack Club Photos`,
      path: `/share/${token}`,
      image: `/share/${encodeURIComponent(token)}.png`,
      imageAlt: title,
    }),
    robots: { index: false, follow: false },
  };
}

export default async function SharedPage({ params }: Props) {
  const { token } = await params;
  const shared = await findShared(token);
  if (!shared) {
    return (
      <Lost
        title="Nothing here"
        description="It got deleted, it moved, or it's private."
      />
    );
  }
  const { media, createdBy } = shared;
  const { caption, event, uploadedBy } = media;
  const file = `/share/${token}/raw`;
  const date = longDay.format(media.takenAt ?? media.uploadedAt);
  return (
    <div className="flex h-dvh flex-col overflow-clip">
      <header className="shrink-0 px-3 py-2 sm:px-4">
        <Link href="/" aria-label="Hack Club Photos, home">
          <BrandWordmark decorative className="w-[84px] sm:w-[96px]" />
        </Link>
      </header>
      <main className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 px-4 pb-[max(1.25rem,var(--safe-bottom))] sm:gap-7">
        {media.mimeType.startsWith("video/") ? (
          <Clip
            src={file}
            className="shared-print max-h-[calc(100dvh-17rem)] max-w-full rounded-xl shadow-2xl"
          />
        ) : (
          <SharedPrint
            src={file}
            alt={caption || media.filename}
            width={media.width}
            height={media.height}
          />
        )}
        <div className="animate-rise flex w-full max-w-xl flex-col items-center text-center [animation-delay:260ms]">
          <h1 className="lettering line-clamp-2 text-balance text-3xl leading-tight sm:text-4xl">
            {caption || `${createdBy.name} sent you this`}
          </h1>
          <p className="mt-1.5 text-pretty text-[15px] text-ink-2">
            {caption ? `${createdBy.name} sent you this. ` : null}
            {uploadedBy.id === createdBy.id
              ? null
              : `Photo by ${getUserDisplayName(uploadedBy)}. `}
            {event.name}, {date}
          </p>
          <div className="mt-4 flex gap-2">
            <ButtonAnchor variant="primary" size="lg" href={file} download>
              <IconDownload size={20} stroke={2.75} />
              Download
            </ButtonAnchor>
            {/* The others can't be opened without knowing about them. */}
            {event.visibility === "public" ? (
              <ButtonLink size="lg" href={`/events/${event.slug}`}>
                See the album
              </ButtonLink>
            ) : null}
          </div>
        </div>
      </main>
    </div>
  );
}
