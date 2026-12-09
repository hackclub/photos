"use client";

import { IconCheck, IconLock, IconPlus } from "@tabler/icons-react";
import Link from "next/link";
import { useState } from "react";
import { buttonClass } from "@/components/ui/button-class";
import { EmptyState, PageHeader, Segmented } from "@/components/ui/kit";
import type { AlbumCard, FolderCard } from "@/lib/albums";
import { cn } from "@/lib/cn";
import { Photo } from "./Photo";

const monthYear = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function Cover({
  src,
  alt,
  className,
  blurDataURL,
}: {
  src: string | null;
  alt: string;
  className?: string;
  blurDataURL?: string | null;
}) {
  return src ? (
    <Photo
      src={src}
      alt={alt}
      blurDataURL={blurDataURL}
      className={cn("size-full", className)}
    />
  ) : (
    <div className={cn("size-full bg-surface", className)} />
  );
}

export function AlbumsView({
  albums,
  folders,
  canCreate,
  signedIn,
  initialTab = "albums",
}: {
  albums: AlbumCard[];
  folders: FolderCard[];
  canCreate: boolean;
  signedIn: boolean;
  initialTab?: "albums" | "folders";
}) {
  const [tab, setTab] = useState<"albums" | "folders">(initialTab);
  const [mine, setMine] = useState(false);
  const shown = mine ? albums.filter((album) => album.isMember) : albums;

  return (
    <>
      <PageHeader
        title="Albums"
        actions={
          <>
            <Segmented
              value={tab}
              onChange={setTab}
              options={[
                { value: "albums", label: "Albums" },
                { value: "folders", label: "Folders" },
              ]}
            />
            {tab === "albums" && signedIn ? (
              <Segmented
                value={mine ? "mine" : "all"}
                onChange={(value) => setMine(value === "mine")}
                options={[
                  { value: "all", label: "All" },
                  { value: "mine", label: "Mine" },
                ]}
              />
            ) : null}
            {canCreate ? (
              <Link
                href="/admin/events/new"
                className={buttonClass("secondary", "md")}
              >
                <IconPlus size={16} stroke={2} />
                New
              </Link>
            ) : null}
          </>
        }
      />

      {tab === "albums" ? (
        shown.length > 0 ? (
          <ul className="grid grid-cols-2 gap-x-3 gap-y-6 px-4 pb-10 sm:grid-cols-3 sm:gap-x-4 sm:px-6 lg:grid-cols-4 2xl:grid-cols-6">
            {shown.map((album) => (
              <li key={album.id}>
                <Link href={`/events/${album.slug}`} className="group block">
                  <div className="aspect-[4/3] overflow-hidden rounded-panel bg-surface">
                    <Cover
                      src={album.cover}
                      blurDataURL={album.coverBlurDataURL}
                      alt={album.name}
                      className="transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                    />
                  </div>
                  <div className="mt-2.5 px-0.5">
                    <p className="flex items-center gap-1.5 truncate text-sm font-medium text-ink">
                      <span className="min-w-0 flex-1 truncate">
                        {album.name}
                      </span>
                      {album.visibility !== "public" ? (
                        <IconLock size={13} className="shrink-0 text-ink-3" />
                      ) : null}
                      {album.isMember ? (
                        <span className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-normal text-ink-2">
                          <IconCheck size={12} aria-hidden="true" />
                          Joined
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-ink-3">
                      {[
                        album.photoCount === 0 ? "No photos yet" : null,
                        album.eventDate
                          ? monthYear.format(new Date(album.eventDate))
                          : null,
                        album.location,
                      ]
                        .filter(Boolean)
                        .join(" · ") || " "}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            title={mine ? "You haven't joined any albums" : "No albums yet"}
            description={
              mine
                ? "Join an album to see it here."
                : "Albums appear here once they're created."
            }
          />
        )
      ) : folders.length > 0 ? (
        <ul className="grid grid-cols-1 gap-4 px-4 pb-10 sm:grid-cols-2 sm:px-6 lg:grid-cols-3 2xl:grid-cols-4">
          {folders.map((folder) => (
            <li key={folder.id}>
              <Link href={`/series/${folder.slug}`} className="group block">
                <div className="aspect-[16/9] overflow-hidden rounded-panel bg-surface">
                  <Cover
                    src={folder.cover}
                    blurDataURL={folder.coverBlurDataURL}
                    alt={folder.name}
                    className="transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                  />
                </div>
                <div className="mt-2.5 px-0.5">
                  <p className="truncate text-sm font-medium text-ink">
                    {folder.name}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-ink-3">
                    {folder.albumCount}{" "}
                    {folder.albumCount === 1 ? "album" : "albums"}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No folders yet" />
      )}
    </>
  );
}
