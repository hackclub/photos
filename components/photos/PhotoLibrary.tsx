"use client";

import {
  IconDownload,
  IconFaceId,
  IconTrash,
  IconUserEdit,
  IconX,
} from "@tabler/icons-react";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { bulkDeleteMedia } from "@/app/actions/bulk";
import {
  getLibraryItem,
  getLibraryPage,
  type LibraryScope,
} from "@/app/actions/library";
import { getDownloadUrl } from "@/app/actions/media";
import IncludesMeDrawer from "@/components/face/IncludesMeDrawer";
import ChangeOwnerModal from "@/components/media/ChangeOwnerModal";
import { Button, EmptyState, IconButton } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import type { LibraryFilters, SortKey } from "@/lib/search/filters";
import type { MediaItem } from "@/types/media";
import { JustifiedGrid, type JustifiedGridHandle } from "./JustifiedGrid";
import { Lightbox } from "./Lightbox";
import { dayLabel, mediaDate } from "./layout";
import { SortMenu } from "./SortMenu";
import { useLiveLibrary } from "./useLiveLibrary";

type View = {
  filters: LibraryFilters;
  sort: SortKey;
  order: "desc" | "asc";
};

export type PhotoLibraryProps = {
  initialItems: MediaItem[];
  initialCursor: string | null;
  scope: LibraryScope;
  viewer: { id: string; isAdmin: boolean } | null;
  /** Show sorting and "Includes me". Search owns all filtering. */
  controls?: boolean;
  /** Face search is scoped to a single album. */
  faceEventId?: string;
  /** Face search across every album (the global gallery). */
  faceAll?: boolean;
  initialPhotoId?: string | null;
  grouped?: boolean;
  empty?: { title: string; description?: string; action?: ReactNode };
  /** Content rendered in the sticky toolbar's left slot. */
  leading?: ReactNode;
  /** Starting filters (e.g. from a search query). */
  filters?: LibraryFilters;
  /** Tapping a photo picks it (e.g. "Blur me") instead of opening it. */
  pickMode?: {
    marked: ReadonlySet<string>;
    onPick: (item: MediaItem) => void;
  };
};

export function PhotoLibrary({
  initialItems,
  initialCursor,
  scope,
  viewer,
  controls = true,
  faceEventId,
  faceAll,
  initialPhotoId,
  grouped = true,
  empty,
  leading,
  pickMode,
  filters: initialFilters,
}: PhotoLibraryProps) {
  const [items, setItems] = useState(initialItems);
  const [cursor, setCursor] = useState(initialCursor);
  const [view, setView] = useState<View>({
    filters: initialFilters ?? {},
    sort: "taken",
    order: "desc",
  });
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  const [origin, setOrigin] = useState<DOMRect | null>(null);
  const [ghostId, setGhostId] = useState<string | null>(null);
  const [extra, setExtra] = useState<MediaItem | null>(null);
  const [faceOpen, setFaceOpen] = useState(false);
  const [faceIds, setFaceIds] = useState<Set<string> | null>(null);
  const [ownerOpen, setOwnerOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [visibleDay, setVisibleDay] = useState<string | null>(null);

  const grid = useRef<JustifiedGridHandle | null>(null);
  const loadingRef = useRef(false);
  const lastIndex = useRef<number | null>(null);
  const generation = useRef(0);
  const scopeKey = JSON.stringify(scope);

  const shown = useMemo(
    () => (faceIds ? items.filter((item) => faceIds.has(item.id)) : items),
    [items, faceIds],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: scope is tracked through scopeKey
  const fetchPage = useCallback(
    async (from: string | null, next: View) =>
      getLibraryPage({
        scope,
        cursor: from,
        filters: next.filters,
        sort: next.sort,
        order: next.order,
      }),
    [scopeKey],
  );

  const loadMore = useCallback(async () => {
    if (!cursor || loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    const mine = generation.current;
    try {
      const page = await fetchPage(cursor, view);
      if (mine !== generation.current) return;
      setItems((prev) => {
        const known = new Set(prev.map((item) => item.id));
        return [...prev, ...page.items.filter((item) => !known.has(item.id))];
      });
      setCursor(page.nextCursor);
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [cursor, fetchPage, view]);

  const reload = useCallback(
    async (next: View) => {
      generation.current += 1;
      const mine = generation.current;
      loadingRef.current = true;
      setLoading(true);
      setFaceIds(null);
      try {
        const page = await fetchPage(null, next);
        if (mine !== generation.current) return;
        setItems(page.items);
        setCursor(page.nextCursor);
        window.scrollTo({ top: 0 });
      } finally {
        loadingRef.current = false;
        setLoading(false);
      }
    },
    [fetchPage],
  );

  const applyView = useCallback(
    (next: View) => {
      setView(next);
      void reload(next);
    },
    [reload],
  );

  // Reset when navigating to a different scope with the same component.
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed on scope
  useEffect(() => {
    generation.current += 1;
    setItems(initialItems);
    setCursor(initialCursor);
    setSelected(new Set());
    setFaceIds(null);
  }, [scopeKey, initialItems, initialCursor]);

  // ---- lightbox ------------------------------------------------------
  const lightboxItems = useMemo(
    () =>
      extra && !shown.some((item) => item.id === extra.id)
        ? [extra, ...shown]
        : shown,
    [shown, extra],
  );

  const syncUrl = useCallback((id: string | null) => {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("photo", id);
    else url.searchParams.delete("photo");
    window.history.replaceState(window.history.state, "", url);
  }, []);

  const open = useCallback(
    (item: MediaItem) => {
      const element = grid.current?.element(item.id);
      setOrigin(element ? element.getBoundingClientRect() : null);
      setOpenId(item.id);
      syncUrl(item.id);
    },
    [syncUrl],
  );

  const change = useCallback((id: string) => {
    setOpenId(id);
  }, []);

  // Keep history writes off the rapid-navigation path. Only the URL waits for
  // a brief pause; the photo and lightbox controls update on every input.
  useEffect(() => {
    if (!openId) return;
    const timer = setTimeout(() => syncUrl(openId), 150);
    return () => clearTimeout(timer);
  }, [openId, syncUrl]);

  const close = useCallback(() => {
    if (openId) grid.current?.reveal(openId);
    setOpenId(null);
    setOrigin(null);
    syncUrl(null);
  }, [openId, syncUrl]);

  // Deep link: /…?photo=<id>
  // biome-ignore lint/correctness/useExhaustiveDependencies: once on mount
  useEffect(() => {
    if (!initialPhotoId) return;
    const known = items.find((item) => item.id === initialPhotoId);
    if (known) {
      setOpenId(known.id);
      return;
    }
    void getLibraryItem(initialPhotoId).then((item) => {
      if (!item) return;
      setExtra(item);
      setOpenId(item.id);
    });
  }, []);

  // ---- selection -----------------------------------------------------
  const toggle = useCallback(
    (item: MediaItem, shiftKey: boolean) => {
      const index = shown.findIndex((candidate) => candidate.id === item.id);
      setSelected((prev) => {
        const next = new Set(prev);
        if (shiftKey && lastIndex.current !== null && index !== -1) {
          const [from, to] = [lastIndex.current, index].sort((a, b) => a - b);
          for (const candidate of shown.slice(from, to + 1)) {
            next.add(candidate.id);
          }
        } else if (next.has(item.id)) {
          next.delete(item.id);
        } else {
          next.add(item.id);
        }
        return next;
      });
      lastIndex.current = index;
    },
    [shown],
  );

  const selectedItems = useMemo(
    () => shown.filter((item) => selected.has(item.id)),
    [shown, selected],
  );
  const canDeleteAll =
    selectedItems.length > 0 && selectedItems.every((item) => item.canDelete);

  const removeIds = useCallback((ids: string[]) => {
    const gone = new Set(ids);
    setItems((prev) => prev.filter((item) => !gone.has(item.id)));
    setExtra((prev) => (prev && gone.has(prev.id) ? null : prev));
    setSelected(new Set());
  }, []);

  const patchItem = useCallback((id: string, patch: Partial<MediaItem>) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
    setExtra((prev) => (prev?.id === id ? { ...prev, ...patch } : prev));
  }, []);

  const deleteSelected = async () => {
    if (
      !window.confirm(`Delete ${selected.size} item(s)? This can't be undone.`)
    ) {
      return;
    }
    const ids = selectedItems.map((item) => item.id);
    const result = await bulkDeleteMedia(ids);
    if (result.success) removeIds(ids);
    else setNotice(result.error ?? "Couldn't delete those items");
  };

  const downloadSelected = async () => {
    if (selectedItems.length > 25) {
      setNotice("Select up to 25 items to download at once.");
      return;
    }
    for (const item of selectedItems) {
      const result = await getDownloadUrl(item.id);
      if (!result.success || !result.url) continue;
      const link = document.createElement("a");
      link.href = result.url;
      link.download = item.filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  };

  // ---- live uploads --------------------------------------------------
  const resyncLive = useCallback(
    (nextCursor: string | null, reset: boolean) => {
      generation.current += 1;
      setCursor(nextCursor);
      if (reset) {
        setSelected(new Set());
        setOpenId(null);
        setExtra(null);
        setFaceIds(null);
        syncUrl(null);
      }
    },
    [syncUrl],
  );
  useLiveLibrary({
    scope,
    filters: view.filters,
    sort: view.sort,
    order: view.order,
    viewerId: viewer?.id ?? null,
    currentIds: items.map((item) => item.id),
    onItems: setItems,
    onResync: resyncLive,
    enabled: !pickMode,
  });

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  // Escape clears selection
  useEffect(() => {
    if (selected.size === 0 || openId) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelected(new Set());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected.size, openId]);

  const selecting = pickMode ? true : selected.size > 0;
  const showToolbar = !pickMode && (controls || leading);
  const showGroups = grouped && view.sort !== "likes";
  const dateSource = view.sort === "uploaded" ? "uploaded" : "taken";
  const firstDay =
    showGroups && shown[0] ? dayLabel(mediaDate(shown[0], dateSource)) : null;

  return (
    <div className="px-1 sm:px-3">
      {showToolbar || (selecting && !pickMode) ? (
        <div className="sticky top-14 z-20 -mx-1 flex min-h-10 items-center gap-2 bg-canvas/95 px-3 py-1 sm:-mx-3 sm:px-6">
          {selecting ? (
            <>
              <IconButton
                label="Clear selection"
                onClick={() => setSelected(new Set())}
              >
                <IconX size={19} stroke={1.75} />
              </IconButton>
              <p className="text-sm font-medium text-ink">
                {selected.size} selected
              </p>
              <div className="ml-auto flex items-center gap-1.5">
                <Button size="sm" variant="ghost" onClick={downloadSelected}>
                  <IconDownload size={16} stroke={1.75} />
                  <span className="hidden sm:inline">Download</span>
                </Button>
                {viewer?.isAdmin ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setOwnerOpen(true)}
                  >
                    <IconUserEdit size={16} stroke={1.75} />
                    <span className="hidden sm:inline">Change owner</span>
                  </Button>
                ) : null}
                {canDeleteAll ? (
                  <Button size="sm" variant="danger" onClick={deleteSelected}>
                    <IconTrash size={16} stroke={1.75} />
                    <span className="hidden sm:inline">Delete</span>
                  </Button>
                ) : null}
              </div>
            </>
          ) : (
            <>
              {leading ??
                (firstDay ? (
                  <h2 className="text-[13px] font-medium text-ink-2">
                    {visibleDay ?? firstDay}
                  </h2>
                ) : null)}
              {controls ? (
                <div className="ml-auto flex items-center gap-2">
                  {(faceEventId || faceAll) && viewer ? (
                    <Button
                      size="sm"
                      variant={faceIds ? "primary" : "secondary"}
                      onClick={() => {
                        if (!faceIds) setFaceOpen(true);
                        // Global search swapped the items out, so reload them.
                        else if (faceEventId) setFaceIds(null);
                        else void reload(view);
                      }}
                    >
                      <IconFaceId size={16} stroke={1.75} />
                      {faceIds ? "Showing you" : "Includes me"}
                    </Button>
                  ) : null}
                  <SortMenu
                    sort={view.sort}
                    order={view.order}
                    onChange={(sort, nextOrder) =>
                      applyView({ ...view, sort, order: nextOrder })
                    }
                  />
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {shown.length === 0 && !loading ? (
        <EmptyState
          title={empty?.title ?? "No photos yet"}
          description={empty?.description}
          action={empty?.action}
        />
      ) : (
        <JustifiedGrid
          ref={grid}
          items={shown}
          grouped={showGroups}
          dateSource={dateSource}
          hideFirstHeader={Boolean(showToolbar && !leading && firstDay)}
          onDayChange={setVisibleDay}
          selecting={selecting}
          selected={pickMode ? pickMode.marked : selected}
          activeId={ghostId}
          onOpen={pickMode ? pickMode.onPick : open}
          onToggle={pickMode ? (item) => pickMode.onPick(item) : toggle}
          onNearEnd={loadMore}
        />
      )}

      {loading ? (
        <div className="flex justify-center py-8">
          <LoadingSpinner label="Loading photos…" />
        </div>
      ) : null}

      {openId ? (
        <Lightbox
          items={lightboxItems}
          currentId={openId}
          origin={origin}
          getThumb={(id) => grid.current?.element(id) ?? null}
          onChange={change}
          onClose={close}
          onNearEnd={loadMore}
          onGhost={setGhostId}
          viewer={viewer}
          onDeleted={(id) => removeIds([id])}
          onPatched={patchItem}
        />
      ) : null}

      {(faceEventId || faceAll) && viewer ? (
        <IncludesMeDrawer
          eventId={faceEventId}
          open={faceOpen}
          onClose={() => setFaceOpen(false)}
          onApply={async (matches) => {
            setFaceOpen(false);
            if (!faceEventId) {
              // Global: load just the matched photos.
              const found = (
                await Promise.all(
                  matches.map((match) => getLibraryItem(match.mediaId)),
                )
              ).filter((item): item is MediaItem => Boolean(item));
              if (found.length === 0) {
                setNotice("We couldn't find any photos of you.");
                return;
              }
              setItems(found);
              setCursor(null);
              setFaceIds(new Set(found.map((item) => item.id)));
              return;
            }
            // make sure the whole album is loaded so matches aren't missed
            let next = cursor;
            let all = items;
            while (next) {
              const page = await fetchPage(next, view);
              all = [...all, ...page.items];
              next = page.nextCursor;
            }
            setItems(all);
            setCursor(null);
            setFaceIds(new Set(matches.map((match) => match.mediaId)));
          }}
        />
      ) : null}

      {ownerOpen ? (
        <ChangeOwnerModal
          isOpen={ownerOpen}
          mediaIds={selectedItems.map((item) => item.id)}
          onClose={() => setOwnerOpen(false)}
          onComplete={() => {
            setOwnerOpen(false);
            setSelected(new Set());
            setNotice("Owner updated");
          }}
        />
      ) : null}

      {notice ? (
        <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-raised px-4 py-2 text-sm text-ink shadow-lg">
          {notice}
        </div>
      ) : null}
    </div>
  );
}
