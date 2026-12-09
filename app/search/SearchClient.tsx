"use client";

import { IconX } from "@tabler/icons-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Cover } from "@/components/photos/Cover";
import { PhotoLibrary } from "@/components/photos/PhotoLibrary";
import { SearchBox } from "@/components/search/SearchBox";
import UserAvatar from "@/components/ui/UserAvatar";
import type { AlbumCard, FolderCard } from "@/lib/albums";
import {
  describeTerm,
  OPERATORS,
  parseQuery,
  queryToFilters,
  removeTerm,
} from "@/lib/search/query";
import type { PublicUser } from "@/lib/user-display";
import type { MediaItem } from "@/types/media";

const monthYear = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-5">
      <h2 className="px-4 pb-2 text-sm font-medium text-ink sm:px-6">
        {title}
      </h2>
      {children}
    </section>
  );
}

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
  const [value, setValue] = useState(q);
  const parsed = useMemo(() => parseQuery(q), [q]);
  const filters = useMemo(() => queryToFilters(parsed), [parsed]);

  const run = (next: string) => {
    const trimmed = next.trim();
    router.push(
      trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : "/search",
    );
  };

  const nothing =
    q &&
    photos.items.length === 0 &&
    albums.length === 0 &&
    folders.length === 0 &&
    people.length === 0;

  return (
    <div className="pb-8">
      <div className="mx-auto max-w-3xl px-4 pt-4 sm:px-6">
        <SearchBox
          size="md"
          autoFocus={!q}
          value={value}
          onChange={setValue}
          onSubmit={run}
        />
        {parsed.terms.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {parsed.terms.map((term) => (
              <span
                key={term.raw}
                className="inline-flex h-7 items-center gap-1 rounded-full border border-line bg-surface pl-3 pr-1.5 text-[13px] text-ink"
              >
                {describeTerm(term)}
                <button
                  type="button"
                  aria-label={`Remove ${term.raw}`}
                  onClick={() => {
                    const next = removeTerm(q, term);
                    setValue(next);
                    run(next);
                  }}
                  className="rounded-full p-0.5 text-ink-3 hover:bg-hover hover:text-ink"
                >
                  <IconX size={13} />
                </button>
              </span>
            ))}
          </div>
        ) : null}
      </div>

      {!q ? (
        <div className="mx-auto mt-6 max-w-3xl px-4 sm:px-6">
          <h2 className="text-sm font-medium text-ink">Search like Slack</h2>
          <p className="mt-1 text-sm text-ink-2">
            Type words to search captions, filenames, albums and people. Add
            filters to narrow it down, and combine as many as you like.
          </p>
          <ul className="mt-4 divide-y divide-line overflow-hidden rounded-panel border border-line">
            {OPERATORS.map((operator) => (
              <li key={operator.key}>
                <button
                  type="button"
                  onClick={() => setValue(`${operator.example} `)}
                  className="flex w-full items-center gap-4 px-4 py-2.5 text-left hover:bg-surface"
                >
                  <code className="w-44 shrink-0 font-mono text-[13px] text-ink">
                    {operator.example}
                  </code>
                  <span className="text-sm text-ink-2">
                    {operator.description}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-ink-3">
            Example:{" "}
            <code className="font-mono">
              sunset from:@maya during:2025 has:location
            </code>
          </p>
        </div>
      ) : null}

      {people.length > 0 ? (
        <Section title="People">
          <ul className="flex gap-2 overflow-x-auto px-4 pb-1 sm:px-6">
            {people.map((person) => (
              <li key={person.id} className="shrink-0">
                <Link
                  href={`/users/${person.handle || person.id}`}
                  className="flex items-center gap-2.5 rounded-full border border-line bg-surface py-1.5 pl-1.5 pr-4 hover:bg-raised"
                >
                  <UserAvatar user={person} size="sm" />
                  <span className="text-sm text-ink">{person.name}</span>
                  {person.handle ? (
                    <span className="text-xs text-ink-3">@{person.handle}</span>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {albums.length > 0 ? (
        <Section title="Albums">
          <ul className="grid grid-cols-2 gap-x-3 gap-y-5 px-4 sm:grid-cols-3 sm:px-6 lg:grid-cols-5 2xl:grid-cols-6">
            {albums.map((album) => (
              <li key={album.id}>
                <Link href={`/events/${album.slug}`} className="group block">
                  <div className="aspect-[4/3] overflow-hidden rounded-panel bg-surface">
                    <Cover
                      seed={album.id}
                      src={album.cover}
                      blurDataURL={album.coverBlurDataURL}
                      alt={album.name}
                    />
                  </div>
                  <p className="mt-2 truncate text-sm font-medium text-ink">
                    {album.name}
                  </p>
                  <p className="truncate text-xs text-ink-3">
                    {[
                      album.eventDate
                        ? monthYear.format(new Date(album.eventDate))
                        : null,
                      album.location,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {folders.length > 0 ? (
        <Section title="Folders">
          <ul className="grid grid-cols-1 gap-3 px-4 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
            {folders.map((folder) => (
              <li key={folder.id}>
                <Link
                  href={`/series/${folder.slug}`}
                  className="flex items-center gap-3 rounded-panel border border-line bg-surface p-2 hover:bg-raised"
                >
                  <div className="size-14 shrink-0 overflow-hidden rounded-ctl bg-raised">
                    <Cover
                      compact
                      seed={folder.id}
                      src={folder.cover}
                      blurDataURL={folder.coverBlurDataURL}
                      alt={folder.name}
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink">
                      {folder.name}
                    </p>
                    <p className="text-xs text-ink-3">
                      {folder.albumCount}{" "}
                      {folder.albumCount === 1 ? "album" : "albums"}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {q && !nothing ? (
        <section aria-label="Photos" className="mt-3">
          <PhotoLibrary
            key={q}
            initialItems={photos.items}
            initialCursor={photos.cursor}
            scope={{ kind: "all" }}
            filters={filters}
            viewer={viewer}
            empty={{
              title: "No matching photos",
              description: "Try fewer filters or different words.",
            }}
          />
        </section>
      ) : null}

      {nothing ? (
        <div className="mx-auto max-w-sm px-6 py-12 text-center">
          <p className="text-base font-medium text-ink">
            Nothing found for “{q}”
          </p>
          <p className="mt-1.5 text-sm text-ink-2">
            Check the spelling, or remove a filter such as{" "}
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
