"use client";

import { IconChevronRight, IconLock, IconPencil } from "@tabler/icons-react";
import Link from "next/link";
import { BannerBackdrop } from "@/components/photos/BannerBackdrop";
import { Photo } from "@/components/photos/Photo";
import { PhotoLibrary } from "@/components/photos/PhotoLibrary";
import { buttonClass } from "@/components/ui/button-class";
import type { AlbumCard } from "@/lib/albums";
import type { MediaItem } from "@/types/media";

const monthYear = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export default function SeriesDetailClient({
  series,
  albums,
  canEdit,
  viewer,
  initialItems,
  initialCursor,
  initialPhotoId,
}: {
  series: {
    id: string;
    name: string;
    description: string | null;
    visibility: "public" | "auth_required" | "unlisted";
    bannerUrl: string | null;
  };
  albums: AlbumCard[];
  canEdit: boolean;
  viewer: { id: string; isAdmin: boolean } | null;
  initialItems: MediaItem[];
  initialCursor: string | null;
  initialPhotoId?: string;
}) {
  return (
    <>
      <header className="relative isolate px-4 pb-3 pt-5 sm:px-6">
        {series.bannerUrl ? <BannerBackdrop url={series.bannerUrl} /> : null}
        <nav
          className="flex items-center gap-1.5 text-[13px] text-ink-2"
          aria-label="Breadcrumb"
        >
          <Link href="/events" className="hover:text-ink">
            Albums
          </Link>
          <IconChevronRight size={13} />
          <Link href="/series" className="hover:text-ink">
            Folders
          </Link>
        </nav>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className="flex items-center gap-2.5 text-2xl font-semibold tracking-tight text-ink">
              {series.name}
              {series.visibility !== "public" ? (
                <span title="Not public" className="text-ink-3">
                  <IconLock size={17} />
                </span>
              ) : null}
            </h1>
            {series.description ? (
              <p className="mt-1.5 max-w-2xl text-sm text-ink-2">
                {series.description}
              </p>
            ) : null}
          </div>
          {canEdit ? (
            <Link
              prefetch={false}
              href={`/admin/series/${series.id}/edit`}
              className={buttonClass("secondary")}
            >
              <IconPencil size={16} stroke={1.75} />
              Edit
            </Link>
          ) : null}
        </div>
      </header>

      {albums.length > 0 ? (
        <section className="pb-6">
          <h2 className="px-4 pb-3 text-sm font-medium text-ink-2 sm:px-6">
            Albums
          </h2>
          <ul className="grid grid-cols-2 gap-x-3 gap-y-6 px-4 sm:grid-cols-3 sm:gap-x-4 sm:px-6 lg:grid-cols-4 2xl:grid-cols-6">
            {albums.map((album) => (
              <li key={album.id}>
                <Link href={`/events/${album.slug}`} className="group block">
                  <div className="aspect-[4/3] overflow-hidden rounded-panel bg-surface">
                    {album.cover ? (
                      <Photo
                        src={album.cover}
                        blurDataURL={album.coverBlurDataURL}
                        alt={album.name}
                        className="size-full"
                      />
                    ) : null}
                  </div>
                  <div className="mt-2.5 px-0.5">
                    <p className="flex items-center gap-1.5 truncate text-sm font-medium text-ink">
                      <span className="truncate">{album.name}</span>
                      {album.visibility !== "public" ? (
                        <IconLock size={13} className="shrink-0 text-ink-3" />
                      ) : null}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-ink-3">
                      {[
                        album.eventDate
                          ? monthYear.format(new Date(album.eventDate))
                          : null,
                        album.location,
                      ]
                        .filter(Boolean)
                        .join(" · ") || " "}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <PhotoLibrary
        initialItems={initialItems}
        initialCursor={initialCursor}
        scope={{ kind: "series", seriesId: series.id }}
        viewer={viewer}
        initialPhotoId={initialPhotoId}
        empty={{
          title: "No photos yet",
          description:
            "Photos added to this folder's albums will show up here.",
        }}
      />
    </>
  );
}
