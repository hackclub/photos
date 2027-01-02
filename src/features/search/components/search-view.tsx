"use client";

import { IconX } from "@tabler/icons-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { profileOf } from "@/components/layout/nav";
import { Avatar } from "@/components/ui/avatar";
import { Button, ButtonLink } from "@/components/ui/button";
import {
  AlbumPile,
  FolderPile,
  PocketGrid,
} from "@/features/albums/components/album-pocket";
import type { AlbumCard, FolderCard } from "@/features/albums/queries";
import { PhotoLibrary } from "@/features/gallery/components/photo-library";
import {
  describeTerm,
  parseQuery,
  queryToFilters,
  removeTerm,
} from "@/features/search/lib/query-language";
import type { MediaItem } from "@/lib/media-types";
import type { PublicUser } from "@/lib/user-display";

/** About a row and a half: the photos below are usually the point. */
const MAX_PLACES = 12;

const searchFor = (query: string) =>
  query.trim()
    ? `/search?${new URLSearchParams({ q: query.trim() })}`
    : "/search";

const IDEAS = [
  { label: "Liked by you", query: "is:liked" },
  { label: "Your uploads", query: "is:mine" },
  { label: "Videos", query: "is:video" },
  { label: "This year", query: `during:${new Date().getUTCFullYear()}` },
  { label: "Past month", query: "after:month" },
  { label: "On the map", query: "has:location" },
  { label: "With comments", query: "has:comments" },
  { label: "Upright", query: "orientation:portrait" },
];

/** Searching for nothing yet. The top bar has people, albums and dates. */
export function SearchIdeas() {
  return (
    <div className="px-4 pt-6 sm:px-6">
      <h1 className="lettering text-3xl leading-tight text-ink">
        What are you looking for?
      </h1>
      <p className="mt-1 text-[15px] text-ink-2">
        Type in the bar above, or start with one of these.
      </p>
      <ul className="mt-4 flex max-w-2xl flex-wrap gap-2">
        {IDEAS.map(({ label, query }) => (
          <li key={query}>
            <ButtonLink href={searchFor(query)}>{label}</ButtonLink>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SearchResults({
  q,
  photos,
  albums,
  folders,
  people,
}: {
  q: string;
  photos: { items: MediaItem[]; nextCursor: string | null };
  albums: AlbumCard[];
  folders: FolderCard[];
  people: PublicUser[];
}) {
  const router = useRouter();
  const parsed = parseQuery(q);
  const [allPlaces, setAllPlaces] = useState(false);
  const places = [
    ...folders.map((folder) => <FolderPile key={folder.id} folder={folder} />),
    ...albums
      .toSorted((a, b) => Number(b.photoCount > 0) - Number(a.photoCount > 0))
      .map((album) => <AlbumPile key={album.id} album={album} />),
  ];
  const found = photos.items.length + places.length + people.length > 0;

  return (
    <div className="pb-8">
      <h1 className="sr-only">Results for {q}</h1>
      {parsed.terms.length > 0 ? (
        <div className="sub-bar flex flex-wrap gap-1.5 px-2 pb-2 pt-0.5 sm:px-4">
          {parsed.terms.map((term) => (
            <span
              key={term.start}
              className="animate-pop inline-flex h-10 items-center rounded-full bg-raised pl-4 pr-2 text-sm font-bold text-ink"
            >
              {describeTerm(term)}
              <button
                type="button"
                aria-label={`Remove ${term.raw}`}
                onClick={() => router.push(searchFor(removeTerm(q, term)))}
                className="-mr-1 flex size-8 items-center justify-center rounded-full hover:bg-hover"
              >
                <IconX size={15} stroke={3.5} />
              </button>
            </span>
          ))}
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
                href={profileOf(person)}
                className="flex items-center gap-2.5 rounded-full py-1 pl-1 pr-4 text-ink hover:bg-raised"
              >
                <Avatar user={person} className="text-ink" />
                <span className="text-[15px] font-semibold">{person.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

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

      {found ? (
        <section aria-label="Photos">
          <PhotoLibrary
            key={q}
            initial={photos}
            scope={{ kind: "all" }}
            filters={queryToFilters(parsed)}
            empty={{ title: "Nothing found", description: "Try other words." }}
          />
        </section>
      ) : (
        <div className="mx-auto max-w-md px-6 py-10 text-center">
          <img
            src="/lost.webp"
            alt=""
            width={416}
            height={439}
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
      )}
    </div>
  );
}
