"use client";

import {
  IconFolderFilled,
  IconLibraryFilled,
  IconSearch,
} from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import LoadingSpinner from "@/components/ui/loading-spinner";
import UserAvatar from "@/components/ui/user-avatar";
import { Photo } from "@/features/gallery/components/photo";
import { globalSearch, type SearchResults } from "@/features/search/actions";
import { parseQuery } from "@/features/search/query";
import { SearchBox } from "./search-box";

type Entry =
  | {
      kind: "album" | "folder";
      id: string;
      label: string;
      hint?: string;
      href: string;
    }
  | {
      kind: "person";
      id: string;
      label: string;
      hint?: string;
      href: string;
      user: SearchResults["users"][number];
    }
  | {
      kind: "photo";
      id: string;
      label: string;
      hint?: string;
      href: string;
      thumb: string | null | undefined;
    };

type Props = {
  /** Start from the search that's on screen, ready to be changed. */
  initial?: string;
  onClose: () => void;
};

/** Mounted fresh each time, so the first frame is already the finished one. */
export function CommandSearch({ open, ...props }: Props & { open: boolean }) {
  return open ? createPortal(<SearchDialog {...props} />, document.body) : null;
}

function SearchDialog({ initial = "", onClose }: Props) {
  const router = useRouter();
  const [query, setQuery] = useState(initial);
  const [results, setResults] = useState<SearchResults | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const token = useRef(0);

  // Instant results for the free-text part of the query.
  const text = parseQuery(query).text;
  useEffect(() => {
    const mine = ++token.current;
    if (text.length < 2) {
      setResults(null);
      setSearching(false);
      setSearchError(null);
      return;
    }
    setSearching(true);
    setSearchError(null);
    const timer = setTimeout(async () => {
      try {
        const response = await globalSearch(text);
        if (mine !== token.current) return;
        if (response.success && response.results) setResults(response.results);
        else setSearchError("Search isn't working right now. Try again?");
      } catch {
        if (mine === token.current)
          setSearchError("Search isn't working right now. Try again?");
      } finally {
        if (mine === token.current) setSearching(false);
      }
    }, 160);
    return () => {
      clearTimeout(timer);
      token.current++;
    };
  }, [text]);

  const go = useCallback(
    (href: string) => {
      onClose();
      router.push(href);
    },
    [onClose, router],
  );

  const entries: Entry[] = results
    ? [
        ...results.events.slice(0, 4).map((event) => ({
          kind: "album" as const,
          id: event.id,
          label: event.name,
          hint: event.locationCity ?? undefined,
          href: `/events/${event.slug}`,
        })),
        ...results.series.slice(0, 3).map((folder) => ({
          kind: "folder" as const,
          id: folder.id,
          label: folder.name,
          href: `/series/${folder.slug}`,
        })),
        ...results.users.slice(0, 4).map((user) => ({
          kind: "person" as const,
          id: user.id,
          label: user.name,
          hint: user.handle ? `@${user.handle}` : undefined,
          href: `/users/${user.handle || user.id}`,
          user,
        })),
        ...results.media.slice(0, 6).map((item) => ({
          kind: "photo" as const,
          id: item.id,
          label: item.caption || item.filename,
          hint: item.event?.name,
          href: item.event
            ? `/events/${item.event.slug}?photo=${item.id}`
            : `/?photo=${item.id}`,
          thumb: item.thumbnailUrl,
        })),
      ]
    : [];

  useEffect(() => {
    const page = document.documentElement;
    const previousOverflow = document.body.style.overflow;
    // Keeps the scrollbar's room, or the whole page would shift sideways.
    if (window.innerWidth > page.clientWidth)
      page.style.scrollbarGutter = "stable";
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
      page.style.scrollbarGutter = "";
    };
  }, []);

  const searchAll = (value: string) =>
    go(`/search?q=${encodeURIComponent(value)}`);

  return (
    <div className="fixed inset-0 z-[95] flex items-start justify-center overflow-y-auto p-2 text-ink sm:p-3">
      <button
        type="button"
        aria-label="Close search"
        className="scrim absolute inset-0 bg-black/75"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search photos, albums, and people"
        className="search-sheet relative max-h-[calc(100dvh-1.5rem)] w-full max-w-2xl overflow-y-auto rounded-[28px] bg-raised shadow-2xl"
      >
        <SearchBox
          autoFocus
          size="lg"
          surface="dialog"
          trailing={
            <button
              type="button"
              onClick={onClose}
              aria-label="Close search"
              className="shrink-0 text-[13px] font-bold text-ink-3 hover:text-ink"
            >
              esc
            </button>
          }
          value={query}
          onChange={setQuery}
          onSubmit={searchAll}
          onEscape={onClose}
          idle={() =>
            query.trim() ? (
              <div className="overflow-hidden border-t border-line">
                <div className="max-h-[56vh] overflow-y-auto p-1.5">
                  {query.trim() ? (
                    <button
                      type="button"
                      onClick={() => searchAll(query.trim())}
                      className="flex w-full items-center gap-3 rounded-ctl px-3 py-3 text-left text-[15px] text-ink hover:bg-hover"
                    >
                      <IconSearch
                        size={19}
                        stroke={2.75}
                        className="mx-2.5 text-ink"
                      />
                      <span className="min-w-0 flex-1 truncate">
                        Search photos for{" "}
                        <span className="font-medium">“{query.trim()}”</span>
                      </span>
                      <kbd className="font-sans text-[15px] font-bold text-ink-3">
                        ↵
                      </kbd>
                    </button>
                  ) : null}
                  {entries.map((entry, index) => (
                    <button
                      key={`${entry.kind}-${entry.id}`}
                      type="button"
                      onClick={() => go(entry.href)}
                      className="animate-roll flex w-full items-center gap-3 rounded-ctl px-3 py-2 text-left hover:bg-hover"
                      style={{ animationDelay: `${index * 28}ms` }}
                    >
                      <EntryIcon entry={entry} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold text-ink">
                          {entry.label}
                        </span>
                        {entry.hint ? (
                          <span className="block truncate text-[13px] text-ink-2">
                            {entry.hint}
                          </span>
                        ) : null}
                      </span>
                      <span className="text-[13px] capitalize text-ink-3">
                        {entry.kind}
                      </span>
                    </button>
                  ))}
                  {searching && entries.length === 0 ? (
                    <div className="flex justify-center px-3 py-4">
                      <LoadingSpinner label="Searching…" />
                    </div>
                  ) : null}
                  {searchError ? (
                    <output className="block px-3 py-4 text-sm text-ink-3">
                      {searchError}
                    </output>
                  ) : null}
                </div>
              </div>
            ) : null
          }
        />
      </div>
    </div>
  );
}

function EntryIcon({ entry }: { entry: Entry }) {
  if (entry.kind === "photo") {
    return (
      <Photo src={entry.thumb} alt="" className="size-10 shrink-0 rounded-md" />
    );
  }
  if (entry.kind === "person") {
    return <UserAvatar user={entry.user} size="sm" className="!size-10" />;
  }
  const Icon = entry.kind === "album" ? IconLibraryFilled : IconFolderFilled;
  return (
    <span className="flex size-10 shrink-0 items-center justify-center text-ink-2">
      <Icon size={22} />
    </span>
  );
}
