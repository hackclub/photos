"use client";

import { IconCheck, IconFilter2, IconPlus, IconX } from "@tabler/icons-react";
import Link from "next/link";
import { useCallback, useMemo, useRef, useState } from "react";
import { scrolling } from "@/components/motion/flights";
import { useReflow } from "@/components/motion/use-flights";
import { buttonClass } from "@/components/ui/button-class";
import { Button, EmptyState, Segmented } from "@/components/ui/kit";
import type { AlbumCard, FolderCard } from "@/features/albums/queries";
import { AlbumPocket, PocketGrid } from "./album-pocket";

const monthYear = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function albumMeta(album: {
  photoCount?: number;
  eventDate: string | Date | null;
  location: string | null;
}) {
  return (
    [
      album.location,
      album.eventDate ? monthYear.format(new Date(album.eventDate)) : null,
    ]
      .filter(Boolean)
      .join(", ") || (album.photoCount === 0 ? "No photos yet" : "No date")
  );
}

export function AlbumGrid({ albums }: { albums: AlbumCard[] }) {
  const filled = albums.filter((album) => album.photoCount > 0);
  const empty = albums.filter((album) => album.photoCount === 0);
  return (
    <>
      {filled.length > 0 ? <Pockets albums={filled} /> : null}
      <EmptyAlbums albums={empty} />
    </>
  );
}

/** The first screen of piles; the rest are made when you get near them. */
const EARLY = 12;
const FIRST = 6;

function Pockets({
  albums,
  before = 0,
}: {
  albums: AlbumCard[];
  /** How many albums come before these on the page. */
  before?: number;
}) {
  return (
    <PocketGrid>
      {albums.map((album, i) => (
        <li key={album.id}>
          <Pocket album={album} at={before + i} />
        </li>
      ))}
    </PocketGrid>
  );
}

function Pocket({ album, at }: { album: AlbumCard; at: number }) {
  return (
    <AlbumPocket
      href={`/events/${album.slug}`}
      name={album.name}
      meta={albumMeta(album)}
      previews={album.previews}
      locked={album.visibility !== "public"}
      joined={album.isMember}
      early={at < EARLY}
      first={at < FIRST}
    />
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
              title={albumMeta({ ...album, photoCount: undefined })}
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

export function FolderGrid({ folders }: { folders: FolderCard[] }) {
  return (
    <PocketGrid>
      {folders.map((folder, i) => (
        <li key={folder.id}>
          <AlbumPocket
            folder
            early={i < EARLY}
            first={i < FIRST}
            href={`/series/${folder.slug}`}
            name={folder.name}
            meta={`${folder.albumCount} ${folder.albumCount === 1 ? "album" : "albums"}`}
            previews={folder.previews}
          />
        </li>
      ))}
    </PocketGrid>
  );
}

type Tab = "all" | "mine" | "folders";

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
  const query = text.trim().toLowerCase();
  const list = useRef<HTMLDivElement>(null);
  const willMove = useReflow(list);
  const filter = (next: string) => {
    willMove();
    setText(next);
  };

  const matches = useCallback(
    (...fields: (string | null | undefined)[]) =>
      query
        .split(/\s+/)
        .every((word) =>
          fields.some((field) => field?.toLowerCase().includes(word)),
        ),
    [query],
  );
  const shown = useMemo(
    () =>
      albums.filter(
        (album) =>
          (tab !== "mine" || album.isMember) &&
          matches(
            album.name,
            album.location,
            album.folder?.name,
            album.eventDate?.slice(0, 4),
          ),
      ),
    [albums, tab, matches],
  );
  const shownFolders = useMemo(
    () => folders.filter((folder) => matches(folder.name, folder.description)),
    [folders, matches],
  );

  // Newest year first, newest album first inside it.
  const years = useMemo(() => {
    const groups = new Map<string, AlbumCard[]>();
    const filled = shown
      .filter((album) => album.photoCount > 0)
      .sort((a, b) => (b.eventDate ?? "").localeCompare(a.eventDate ?? ""));
    for (const album of filled) {
      const year = album.eventDate?.slice(0, 4) ?? "No date";
      const group = groups.get(year);
      if (group) group.push(album);
      else groups.set(year, [album]);
    }
    return [...groups];
  }, [shown]);
  const empty = shown.filter((album) => album.photoCount === 0);
  const jumps = [
    ...years.map(([year]) => ({ id: `year-${year}`, label: year })),
    ...(empty.length > 0 && years.length > 0
      ? [{ id: "empty-albums", label: "No photos yet" }]
      : []),
  ];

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
        <label className="flex h-10 min-w-0 items-center gap-2.5 rounded-full max-sm:order-last max-sm:basis-full sm:flex-1 bg-raised px-4 ring-ink transition-shadow focus-within:bg-hover sm:max-w-xs">
          <IconFilter2 size={18} stroke={2.75} className="shrink-0 text-ink" />
          <span className="sr-only">Filter this list</span>
          <input
            data-search-input
            value={text}
            onChange={(event) => filter(event.target.value)}
            onKeyDown={(event) => event.key === "Escape" && filter("")}
            placeholder={
              tab === "folders"
                ? "Filter folders"
                : "Filter by name, place, year"
            }
            className="h-full min-w-0 flex-1 bg-transparent text-[15px] font-medium text-ink placeholder:text-ink-2"
          />
          {text ? (
            <button
              type="button"
              aria-label="Clear filter"
              onClick={() => filter("")}
              className="-mr-1 shrink-0 text-ink-2 hover:text-ink"
            >
              <IconX size={18} stroke={2.75} />
            </button>
          ) : null}
        </label>
        {tab !== "folders" && jumps.length > 1 ? (
          <nav
            aria-label="Jump to year"
            className="no-scrollbar flex min-w-0 gap-0.5 overflow-x-auto max-lg:hidden"
          >
            {jumps.map((jump) => (
              <button
                key={jump.id}
                type="button"
                onClick={() =>
                  document.getElementById(jump.id)?.scrollIntoView({
                    behavior: scrolling(),
                  })
                }
                className="shrink-0 rounded-full px-3 py-1.5 text-[15px] font-semibold text-ink-2 transition-colors hover:bg-raised hover:text-ink"
              >
                {jump.label}
              </button>
            ))}
          </nav>
        ) : null}
        {canCreate ? (
          <Link
            href="/admin/events/new"
            className={buttonClass(
              "secondary",
              "md",
              "ml-auto max-sm:size-10 max-sm:p-0",
            )}
          >
            <IconPlus size={18} stroke={3} />
            <span className="max-sm:sr-only">New album</span>
          </Link>
        ) : null}
      </div>

      <div ref={list} className="pb-8 pt-2">
        {tab === "folders" ? (
          shownFolders.length > 0 ? (
            <FolderGrid folders={shownFolders} />
          ) : (
            <EmptyState
              title={query ? "No folders like that" : "No folders yet"}
            />
          )
        ) : shown.length > 0 ? (
          <>
            {years.map(([year, group], i) => (
              <section
                key={year}
                id={`year-${year}`}
                className="scroll-mt-32 pb-7"
              >
                <h2 className="px-3 pb-2 text-[15px] font-semibold text-ink sm:px-5">
                  {year}
                </h2>
                <Pockets
                  albums={group}
                  before={years
                    .slice(0, i)
                    .reduce((sum, [, albums]) => sum + albums.length, 0)}
                />
              </section>
            ))}
            <EmptyAlbums albums={empty} />
          </>
        ) : (
          <EmptyState
            title={
              query
                ? "No albums like that"
                : tab === "mine"
                  ? "You're not in any albums yet"
                  : "No albums yet"
            }
            description={
              query
                ? "Try another name, place or year."
                : tab === "mine"
                  ? "Join one and it'll be here."
                  : "Someone has to make one first."
            }
            action={
              tab === "mine" ? (
                <Button onClick={() => setTab("all")}>See all albums</Button>
              ) : undefined
            }
          />
        )}
      </div>
    </>
  );
}
