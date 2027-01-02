"use client";

import { IconCheck, IconFilter2, IconPlus } from "@tabler/icons-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { scrolling } from "@/components/motion/flights";
import { useReflow } from "@/components/motion/use-flights";
import { Button, ButtonLink } from "@/components/ui/button";
import { SearchInput } from "@/components/ui/field";
import { EmptyState } from "@/components/ui/page";
import { Segmented } from "@/components/ui/segmented";
import type { AlbumCard, FolderCard } from "@/features/albums/queries";
import {
  AlbumPile,
  FolderPile,
  PocketGrid,
  placeAndMonth,
} from "./album-pocket";

/** Fewer than this, and you see them all anyway. */
const ENOUGH = 12;

const hasPhotos = (album: AlbumCard) => album.photoCount > 0;

/** Albums as piles, and the ones without photos as names below. */
export function AlbumGrid({ albums }: { albums: AlbumCard[] }) {
  const filled = albums.filter(hasPhotos);
  return (
    <>
      {filled.length > 0 ? (
        <PocketGrid>
          {filled.map((album, index) => (
            <AlbumPile key={album.id} album={album} at={index} />
          ))}
        </PocketGrid>
      ) : null}
      <EmptyAlbums albums={albums.filter((album) => !hasPhotos(album))} />
    </>
  );
}

/** Albums without photos stay findable, but only take up a name each. */
function EmptyAlbums({ albums }: { albums: AlbumCard[] }) {
  if (albums.length === 0) return null;
  return (
    <section id="empty-albums" className="scroll-mt-32 px-3 pt-2 sm:px-5">
      <h2 className="text-[15px] font-semibold text-ink">No photos yet</h2>
      <ul className="-mx-2 mt-1 grid grid-cols-[repeat(auto-fill,minmax(min(100%,230px),1fr))]">
        {albums.map((album) => (
          <li key={album.id} className="min-w-0">
            <Link
              href={`/events/${album.slug}`}
              prefetch={false}
              title={placeAndMonth(album)}
              className="flex h-9 items-center gap-1.5 rounded-ctl px-2 text-[15px] text-ink-2 hover:bg-raised hover:text-ink"
            >
              <span className="truncate">{album.name}</span>
              {album.isMember ? (
                <IconCheck
                  size={15}
                  stroke={2.5}
                  aria-label="Joined"
                  className="shrink-0"
                />
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

type Tab = "all" | "mine" | "folders";

const NOTHING: Record<
  Tab | "filtered" | "filteredFolders",
  { title: string; description?: string }
> = {
  all: {
    title: "No albums yet",
    description: "Someone has to make one first.",
  },
  mine: {
    title: "You're not in any albums yet",
    description: "Join one and it'll be here.",
  },
  folders: { title: "No folders yet" },
  filtered: {
    title: "No albums like that",
    description: "Try another name, place or year.",
  },
  filteredFolders: { title: "No folders like that" },
};

export function AlbumsView({
  albums,
  folders,
  canCreate,
  signedIn,
  initialTab = "all",
}: {
  albums: AlbumCard[];
  folders: FolderCard[];
  canCreate: boolean;
  signedIn: boolean;
  initialTab?: Tab;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [text, setText] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const willMove = useReflow(list);
  const isFolders = tab === "folders";

  const words = text.trim().toLowerCase().split(/\s+/);
  const matches = (...fields: (string | null | undefined)[]) => {
    const all = fields.join(" ").toLowerCase();
    return words.every((word) => all.includes(word));
  };
  const shownFolders = folders.filter((folder) =>
    matches(folder.name, folder.description),
  );
  const shown = albums.filter(
    (album) =>
      (tab !== "mine" || album.isMember) &&
      matches(
        album.name,
        album.location,
        album.folder?.name,
        album.eventDate?.slice(0, 4),
      ),
  );
  const sorted = shown
    .filter(hasPhotos)
    .sort((a, b) => (b.eventDate ?? "").localeCompare(a.eventDate ?? ""));
  const years = [
    ...Map.groupBy(
      sorted,
      (album) => album.eventDate?.slice(0, 4) ?? "No date",
    ),
  ];
  const empty = shown.filter((album) => !hasPhotos(album));
  const jumps = [
    ...years.map(([year]) => ({ id: `year-${year}`, label: year })),
    ...(empty.length > 0 && years.length > 0
      ? [{ id: "empty-albums", label: "No photos yet" }]
      : []),
  ];
  const nothing = (isFolders ? shownFolders : shown).length === 0;

  return (
    <>
      <h1 className="sr-only">Albums</h1>
      <div className="sub-bar flex flex-wrap items-center gap-x-3 gap-y-1.5 px-2 pb-2 pt-1 sm:px-4">
        <Segmented
          value={tab}
          onChange={(next) => {
            willMove();
            setTab(next);
          }}
          options={[
            { value: "all", label: "All" },
            ...(signedIn ? [{ value: "mine" as const, label: "Mine" }] : []),
            { value: "folders", label: "Folders" },
          ]}
        />
        {(isFolders ? folders : albums).length > ENOUGH ? (
          <SearchInput
            icon={IconFilter2}
            label={isFolders ? "Filter folders" : "Filter by name, place, year"}
            value={text}
            onChange={(event) => {
              willMove();
              setText(event.target.value);
            }}
            className="max-sm:order-last max-sm:basis-full sm:max-w-xs"
          />
        ) : null}
        {!isFolders && jumps.length > 1 ? (
          <nav
            aria-label="Jump to year"
            className="no-scrollbar flex min-w-0 gap-0.5 overflow-x-auto max-lg:hidden"
          >
            {jumps.map((jump) => (
              <button
                key={jump.id}
                type="button"
                onClick={() =>
                  document
                    .getElementById(jump.id)
                    ?.scrollIntoView({ behavior: scrolling() })
                }
                className="shrink-0 rounded-full px-3 py-1.5 text-[15px] font-semibold text-ink-2 transition-colors hover:bg-raised hover:text-ink"
              >
                {jump.label}
              </button>
            ))}
          </nav>
        ) : null}
        {canCreate ? (
          <ButtonLink
            href="/admin/events/new"
            className="ml-auto max-sm:size-10 max-sm:p-0"
          >
            <IconPlus size={18} stroke={3} />
            <span className="max-sm:sr-only">New album</span>
          </ButtonLink>
        ) : null}
      </div>

      <div ref={list} className="pb-8 pt-2">
        {nothing ? (
          <EmptyState
            {...NOTHING[
              text.trim() ? (isFolders ? "filteredFolders" : "filtered") : tab
            ]}
            action={
              tab === "mine" ? (
                <Button onClick={() => setTab("all")}>See all albums</Button>
              ) : undefined
            }
          />
        ) : isFolders ? (
          <PocketGrid>
            {shownFolders.map((folder, index) => (
              <FolderPile key={folder.id} folder={folder} at={index} />
            ))}
          </PocketGrid>
        ) : (
          <>
            {years.map(([year, group]) => (
              <section
                key={year}
                id={`year-${year}`}
                className="scroll-mt-32 pb-7"
              >
                <h2 className="px-3 pb-2 text-[15px] font-semibold text-ink sm:px-5">
                  {year}
                </h2>
                <PocketGrid>
                  {group.map((album) => (
                    <AlbumPile
                      key={album.id}
                      album={album}
                      at={sorted.indexOf(album)}
                    />
                  ))}
                </PocketGrid>
              </section>
            ))}
            <EmptyAlbums albums={empty} />
          </>
        )}
      </div>
    </>
  );
}
