"use client";

import { IconAlbum, IconFolder, IconSearch } from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { globalSearch, type SearchResults } from "@/app/actions/search";
import { Photo } from "@/components/photos/Photo";
import { SearchBox } from "@/components/search/SearchBox";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import UserAvatar from "@/components/ui/UserAvatar";
import { parseQuery } from "@/lib/search/query";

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

export function CommandSearch({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResults | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const token = useRef(0);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setResults(null);
    }
  }, [open]);

  // Instant results for the free-text part of the query.
  const text = parseQuery(query).text;
  useEffect(() => {
    const mine = ++token.current;
    if (!open || text.length < 2) {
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
        else setSearchError("Search is unavailable. Try again.");
      } catch {
        if (mine === token.current)
          setSearchError("Search is unavailable. Try again.");
      } finally {
        if (mine === token.current) setSearching(false);
      }
    }, 160);
    return () => {
      clearTimeout(timer);
      token.current++;
    };
  }, [text, open]);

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
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [open]);

  if (!open || typeof document === "undefined") return null;

  const searchAll = (value: string) =>
    go(`/search?q=${encodeURIComponent(value)}`);

  return createPortal(
    <div className="fixed inset-0 z-[95] flex items-center justify-center overflow-y-auto p-3 sm:p-6">
      <button
        type="button"
        aria-label="Close search"
        className="absolute inset-0 bg-black/70"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search photos, albums, and people"
        className="relative my-auto max-h-[calc(100dvh-3rem)] w-full max-w-2xl overflow-y-auto rounded-panel border border-line-strong bg-raised shadow-2xl focus-within:border-ink-3"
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
              className="shrink-0 rounded border border-line px-1.5 py-0.5 font-mono text-[11px] text-ink-3 hover:text-ink"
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
                      className="flex w-full items-center gap-3 rounded-ctl px-3 py-2.5 text-left text-sm text-ink hover:bg-hover"
                    >
                      <IconSearch
                        size={17}
                        stroke={1.5}
                        className="text-ink-3"
                      />
                      <span className="min-w-0 flex-1 truncate">
                        Search photos for{" "}
                        <span className="font-medium">“{query.trim()}”</span>
                      </span>
                      <kbd className="rounded border border-line px-1.5 font-mono text-[11px] text-ink-3">
                        ↵
                      </kbd>
                    </button>
                  ) : null}
                  {entries.map((entry) => (
                    <button
                      key={`${entry.kind}-${entry.id}`}
                      type="button"
                      onClick={() => go(entry.href)}
                      className="flex w-full items-center gap-3 rounded-ctl px-3 py-2 text-left hover:bg-hover"
                    >
                      <EntryIcon entry={entry} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-ink">
                          {entry.label}
                        </span>
                        {entry.hint ? (
                          <span className="block truncate text-xs text-ink-3">
                            {entry.hint}
                          </span>
                        ) : null}
                      </span>
                      <span className="text-[11px] capitalize text-ink-3">
                        {entry.kind}
                      </span>
                    </button>
                  ))}
                  {searching ? (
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
    </div>,
    document.body,
  );
}

function EntryIcon({ entry }: { entry: Entry }) {
  if (entry.kind === "photo") {
    return (
      <Photo src={entry.thumb} alt="" className="size-9 shrink-0 rounded-md" />
    );
  }
  if (entry.kind === "person") {
    return <UserAvatar user={entry.user} size="sm" className="!size-9" />;
  }
  const Icon = entry.kind === "album" ? IconAlbum : IconFolder;
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-surface text-ink-2">
      <Icon size={18} stroke={1.5} />
    </span>
  );
}
