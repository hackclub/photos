"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { PHOTOS_UPLOADED } from "@/features/uploads/lib/queue";
import type {
  LibraryFilters,
  LibraryScope,
  SortKey,
} from "@/lib/library-filters";
import type { MediaItem } from "@/lib/media-types";
import { query } from "@/lib/query";
import { mergeUpdates } from "./live";

export type View = {
  filters: LibraryFilters;
  sort: SortKey;
  order: "desc" | "asc";
};

const PAGE = 160;
const POLL_MS = 15_000;
/** After this long without an answer, what's there might not be allowed any more. */
const TRUST_MS = 60_000;

/**
 * The photos of a wall: page after page as you scroll, sorted how you like, and
 * kept up to date. `onMove` runs right before they change places.
 */
export function useLibrary({
  scope,
  initial,
  filters = {},
  live,
  onMove,
  onReset,
}: {
  scope: LibraryScope;
  initial: { items: MediaItem[]; nextCursor: string | null };
  filters?: LibraryFilters;
  live: boolean;
  onMove: () => void;
  /** You may see other photos than before, so let go of everything. */
  onReset: () => void;
}) {
  const [items, setItems] = useState(initial.items);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [view, setView] = useState<View>({
    filters,
    sort: "taken",
    order: "desc",
  });
  const [loading, setLoading] = useState(false);
  /** The list starts at a chosen month instead of the newest photo. */
  const [jumped, setJumped] = useState(false);
  const request = useRef<AbortController | null>(null);

  const load = async (next: View, from: string | null) => {
    request.current?.abort();
    const mine = new AbortController();
    request.current = mine;
    setLoading(true);
    try {
      const page = await query(
        "library",
        { ...next, scope, cursor: from, limit: PAGE },
        mine.signal,
      );
      return mine.signal.aborted ? null : page;
    } catch {
      // Scrolling on asks again.
      return null;
    } finally {
      if (request.current === mine) {
        request.current = null;
        setLoading(false);
      }
    }
  };

  const more = async () => {
    if (!cursor || request.current) return;
    const page = await load(view, cursor);
    if (!page) return;
    setItems((now) => {
      const known = new Set(now.map((item) => item.id));
      return [...now, ...page.items.filter((item) => !known.has(item.id))];
    });
    setCursor(page.nextCursor);
  };

  const restart = async (next: View, from: string | null = null) => {
    setView(next);
    setJumped(from !== null);
    const page = await load(next, from);
    if (!page) return;
    onMove();
    setItems(page.items);
    setCursor(page.nextCursor);
    window.scrollTo({ top: 0 });
  };

  /** Everything there is, for when you have to look through all of it. */
  const all = async () => {
    let list = items;
    let next = cursor;
    while (next) {
      const page = await load(view, next);
      if (!page) break;
      list = [...list, ...page.items];
      next = page.nextCursor;
    }
    show(list, next);
    return list;
  };

  const show = (list: MediaItem[], next: string | null = null) => {
    onMove();
    setItems(list);
    setCursor(next);
  };

  /** From the end of a month (YYYY-MM), or from the newest again. */
  const jump = (month: string | null) => {
    if (!month) return restart(view);
    const [year, number] = month.split("-").map(Number);
    const end = Date.UTC(year, number, 1) - 1;
    return restart(view, `${end}_ffffffff-ffff-ffff-ffff-ffffffffffff`);
  };

  const remove = useCallback((ids: readonly string[]) => {
    setItems((now) => now.filter((item) => !ids.includes(item.id)));
  }, []);
  const patch = useCallback((id: string, changes: Partial<MediaItem>) => {
    setItems((now) =>
      now.map((item) => (item.id === id ? { ...item, ...changes } : item)),
    );
  }, []);

  // The server rendered this page again, with what's there now.
  const scopeKey = JSON.stringify(scope);
  const shownFor = useRef({ scopeKey, initial: initial.items });
  useEffect(() => {
    const before = shownFor.current;
    if (before.scopeKey === scopeKey && before.initial === initial.items) {
      return;
    }
    shownFor.current = { scopeKey, initial: initial.items };
    request.current?.abort();
    setItems(initial.items);
    setCursor(initial.nextCursor);
    setJumped(false);
  }, [scopeKey, initial.items, initial.nextCursor]);

  useLive({
    enabled: live && !jumped && view.sort === "uploaded",
    scope,
    view,
    onPage: (page, startOver) => {
      const overlaps = items.some((item) => page.items[0]?.id === item.id);
      const known = new Set(items.map((item) => item.id));
      // So many new ones that there's a gap: scroll on from the new ones.
      const gap =
        page.nextCursor !== null &&
        !overlaps &&
        !page.items.some((item) => known.has(item.id));
      onMove();
      setItems((now) => mergeUpdates(now, page, view.order, startOver));
      if (startOver || gap || items.length < PAGE) setCursor(page.nextCursor);
      if (startOver) onReset();
    },
  });

  return {
    items,
    view,
    loading,
    jumped,
    more,
    restart,
    jump,
    all,
    show,
    remove,
    patch,
  };
}

type Updates = Awaited<ReturnType<typeof query<"libraryUpdates">>>;
const NOTHING: Updates = {
  items: [],
  nextCursor: null,
  visibleEventIds: [],
  accessKey: "",
};

/** Asks for new photos now and then, and right when there's reason to. */
function useLive({
  enabled,
  scope,
  view,
  onPage,
}: {
  enabled: boolean;
  scope: LibraryScope;
  view: View;
  onPage: (page: Updates, startOver: boolean) => void;
}) {
  const tell = useEffectEvent(onPage);
  const key = JSON.stringify({
    scope,
    filters: view.filters,
    order: view.order,
  });
  useEffect(() => {
    if (!enabled) return;
    const stop = new AbortController();
    const { signal } = stop;
    let timer: ReturnType<typeof setTimeout>;
    let failures = 0;
    let access: string | null = null;
    let heardAt = Date.now();
    let busy = false;

    const ask = async () => {
      clearTimeout(timer);
      if (busy) return;
      busy = true;
      if (document.visibilityState === "visible" && navigator.onLine) {
        try {
          const page = await query("libraryUpdates", JSON.parse(key), signal);
          if (signal.aborted) return;
          tell(page, access !== null && access !== page.accessKey);
          access = page.accessKey;
          heardAt = Date.now();
          failures = 0;
        } catch {
          if (signal.aborted) return;
          failures++;
          if (Date.now() - heardAt > TRUST_MS && access !== "") {
            access = "";
            tell(NOTHING, true);
          }
        }
      }
      busy = false;
      const wait = POLL_MS * 2 ** Math.min(failures, 2);
      timer = setTimeout(ask, wait + Math.random() * 1000);
    };
    void ask();
    document.addEventListener("visibilitychange", ask, { signal });
    window.addEventListener("online", ask, { signal });
    window.addEventListener(PHOTOS_UPLOADED, ask, { signal });
    return () => {
      stop.abort();
      clearTimeout(timer);
    };
  }, [enabled, key]);
}
