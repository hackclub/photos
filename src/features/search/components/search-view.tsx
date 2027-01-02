"use client";

import { IconX } from "@tabler/icons-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/kit";
import UserAvatar from "@/components/ui/user-avatar";
import {
  AlbumPocket,
  PocketGrid,
} from "@/features/albums/components/album-pocket";
import { albumMeta } from "@/features/albums/components/albums-view";
import type { AlbumCard, FolderCard } from "@/features/albums/queries";
import { PhotoLibrary } from "@/features/gallery/components/photo-library";
import {
  describeTerm,
  OPERATORS,
  parseQuery,
  queryToFilters,
  removeTerm,
} from "@/features/search/query";
import type { MediaItem } from "@/lib/media-types";
import type { PublicUser } from "@/lib/user-display";

/** About a row and a half: the photos below are usually the point. */
const MAX_PLACES = 12;

export default function SearchClient({
  q,
  viewer,
  photos,
  albums,
  folders,
  people,
}: {
  q: string;
  viewer: { id: string; isAdmin: boolean } | null;
  photos: { items: MediaItem[]; cursor: string | null };
  albums: AlbumCard[];
  folders: FolderCard[];
  people: PublicUser[];
}) {
  const router = useRouter();
  const parsed = useMemo(() => parseQuery(q), [q]);
  const filters = useMemo(() => queryToFilters(parsed), [parsed]);

  const run = (next: string) => {
    const trimmed = next.trim();
    router.push(
      trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : "/search",
    );
  };

  const [allPlaces, setAllPlaces] = useState(false);
  const places = [
    ...folders.map((folder) => (
      <li key={folder.id}>
        <AlbumPocket
          folder
          href={`/series/${folder.slug}`}
          name={folder.name}
          meta={`${folder.albumCount} ${folder.albumCount === 1 ? "album" : "albums"}`}
          previews={folder.previews}
        />
      </li>
    )),
    ...[...albums]
      .sort((a, b) => Number(b.photoCount > 0) - Number(a.photoCount > 0))
      .map((album) => (
        <li key={album.id}>
          <AlbumPocket
            href={`/events/${album.slug}`}
            name={album.name}
            meta={albumMeta(album)}
            previews={album.previews}
            locked={album.visibility !== "public"}
            joined={album.isMember}
          />
        </li>
      )),
  ];

  const nothing =
    q &&
    photos.items.length === 0 &&
    albums.length === 0 &&
    folders.length === 0 &&
    people.length === 0;

  return (
    <div className="pb-8">
      {parsed.terms.length > 0 ? (
        <div className="sub-bar flex flex-wrap gap-1.5 px-2 pb-2 pt-0.5 sm:px-4">
          {parsed.terms.map((term) => (
            <span
              key={term.raw}
              className="animate-pop inline-flex h-9 items-center gap-1 rounded-full bg-raised pl-4 pr-2 text-sm font-bold text-ink"
            >
              {describeTerm(term)}
              <button
                type="button"
                aria-label={`Remove ${term.raw}`}
                onClick={() => {
                  const next = removeTerm(q, term);
                  run(next);
                }}
                className="rounded-full p-1 hover:bg-hover"
              >
                <IconX size={15} stroke={3.5} />
              </button>
            </span>
          ))}
        </div>
      ) : null}

      {!q ? (
        <div className="px-4 pt-4 sm:px-6">
          <h1 className="lettering text-3xl leading-tight text-ink">
            Search filters
          </h1>
          <p className="mt-1 text-[15px] text-ink-2">
            Add these to a search to narrow it down. Use as many as you like.
          </p>
          <ul className="mt-4 grid gap-x-8 gap-y-2 sm:grid-cols-2 xl:grid-cols-3">
            {OPERATORS.map((operator) => (
              <li key={operator.key} className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => run(operator.example)}
                  className="shrink-0 rounded-ctl bg-raised px-3 py-1.5 font-mono text-sm text-ink hover:bg-hover"
                >
                  {operator.example}
                </button>
                <span className="text-[15px] text-ink-2">
                  {operator.description}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {people.length > 0 ? (
        <ul
          aria-label="People"
          className="no-scrollbar flex gap-2.5 overflow-x-auto px-3 pt-4 sm:px-5"
        >
          {people.map((person) => (
            <li key={person.id} className="shrink-0">
              <Link
                href={`/users/${person.handle || person.id}`}
                className="flex items-center gap-2.5 rounded-full py-1 pl-1 pr-4 text-ink hover:bg-raised"
              >
                <UserAvatar user={person} size="md" className="text-ink" />
                <span className="text-[15px] font-semibold">{person.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      {/* Folders and albums share one grid; a folder is the one with a tab. */}
      {places.length > 0 ? (
        <section aria-label="Albums and folders" className="pb-3 pt-4">
          <PocketGrid>
            {places.slice(0, allPlaces ? undefined : MAX_PLACES)}
          </PocketGrid>
          {places.length > MAX_PLACES && !allPlaces ? (
            <Button
              onClick={() => setAllPlaces(true)}
              className="mx-3 mt-4 sm:mx-5"
            >
              Show all {places.length} albums and folders
            </Button>
          ) : null}
        </section>
      ) : null}

      {q && !nothing ? (
        <section aria-label="Photos">
          <PhotoLibrary
            key={q}
            initialItems={photos.items}
            initialCursor={photos.cursor}
            scope={{ kind: "all" }}
            filters={filters}
            viewer={viewer}
            empty={{
              title: "Nothing found",
              description: "Try other words.",
            }}
          />
        </section>
      ) : null}

      {nothing ? (
        <div className="mx-auto max-w-md px-6 py-10 text-center">
          <img
            src="/lost.webp"
            alt=""
            width={890}
            height={939}
            className="mx-auto mb-5 w-40"
          />
          <p className="lettering text-2xl leading-tight text-ink">
            Nothing for “{q}”
          </p>
          <p className="mt-2 text-[15px] text-ink-2">
            Check the spelling, or drop a filter like{" "}
            <code className="font-mono text-ink">
              {parsed.terms[0]?.raw ?? "from:@name"}
            </code>
            .
          </p>
        </div>
      ) : null}
    </div>
  );
}
