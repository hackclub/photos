"use client";

import {
  IconDownload,
  IconFaceId,
  IconTrash,
  IconUserEdit,
  IconX,
} from "@tabler/icons-react";
import dynamic from "next/dynamic";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { bulkDeleteMedia } from "@/app/actions/bulk";
import {
  getLibraryItem,
  getLibraryPage,
  type LibraryScope,
} from "@/app/actions/library";
import { getDownloadUrl } from "@/app/actions/media";
import ChangeOwnerModal from "@/components/media/ChangeOwnerModal";
import ConfirmModal from "@/components/ui/ConfirmModal";
import { Button, EmptyState, IconButton } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { cn } from "@/lib/cn";
import type { LibraryFilters, SortKey } from "@/lib/search/filters";
import type { MediaItem } from "@/types/media";
import { JustifiedGrid, type JustifiedGridHandle } from "./JustifiedGrid";
import { Lightbox } from "./Lightbox";
import { clusterByAlbum } from "./layout";
import { PickedStack } from "./PickedStack";
import { useLiveLibrary } from "./useLiveLibrary";
import { VIEW_TOOLS_ID, ViewMenu } from "./ViewMenu";

// Camera, QR codes and all: only for people who press "Includes me".
const IncludesMeDrawer = dynamic(
  () => import("@/components/face/IncludesMeDrawer"),
  { ssr: false },
);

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
  /** The page's name and buttons, above the photos. */
  lead?: ReactNode;
  /** Starting filters (e.g. from a search query). */
  filters?: LibraryFilters;
  /** Tapping a photo picks it (e.g. "Blur me") instead of opening it. */
  pickMode?: {
    marked: ReadonlySet<string>;
    onPick: (item: MediaItem, all: MediaItem[]) => void;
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
  lead,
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
  /** The list starts at a chosen month instead of the newest photo. */
  const [jumped, setJumped] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  const [origin, setOrigin] = useState<DOMRect | null>(null);
  const [ghostId, setGhostId] = useState<string | null>(null);
  const [extra, setExtra] = useState<MediaItem | null>(null);
  const [faceOpen, setFaceOpen] = useState(false);
  /** Stays once opened, so a running search isn't thrown away. */
  const [faceUsed, setFaceUsed] = useState(false);
  const [faceIds, setFaceIds] = useState<Set<string> | null>(null);
  const [ownerOpen, setOwnerOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  /** The top bar's place for this gallery's tools. */
  const [toolSlot, setToolSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setToolSlot(document.getElementById(VIEW_TOOLS_ID)), []);

  const grid = useRef<JustifiedGridHandle | null>(null);
  const loadingRef = useRef(false);
  const lastIndex = useRef<number | null>(null);
  const generation = useRef(0);
  const scopeKey = JSON.stringify(scope);

  const showGroups = grouped && view.sort !== "likes";
  const showAlbum = scope.kind !== "event";
  const dateSource = view.sort === "uploaded" ? "uploaded" : "taken";
  const shown = useMemo(() => {
    const list = faceIds ? items.filter((item) => faceIds.has(item.id)) : items;
    return showGroups && showAlbum ? clusterByAlbum(list, dateSource) : list;
  }, [items, faceIds, showGroups, showAlbum, dateSource]);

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
    async (next: View, from: string | null = null) => {
      generation.current += 1;
      const mine = generation.current;
      loadingRef.current = true;
      setLoading(true);
      setFaceIds(null);
      try {
        const page = await fetchPage(from, next);
        if (mine !== generation.current) return;
        grid.current?.willMove();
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

  /** Restart the list at the end of a month (YYYY-MM), or at the newest. */
  const jumpTo = useCallback(
    async (month: string | null) => {
      setJumped(month !== null);
      if (!month) return reload(view);
      const [year, index] = month.split("-").map(Number);
      const end = Date.UTC(year, index, 1) - 1;
      return reload(view, `${end}_ffffffff-ffff-ffff-ffff-ffffffffffff`);
    },
    [reload, view],
  );

  const applyView = useCallback(
    (next: View) => {
      setView(next);
      setJumped(false);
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
    setJumped(false);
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

  const [openedByKey, setOpenedByKey] = useState(false);
  const open = useCallback(
    (item: MediaItem, byKey = false) => {
      setOpenedByKey(byKey);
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
    const timer = setTimeout(() => {
      syncUrl(openId);
      // Keep its place on the wall on screen, so it can fly back there.
      grid.current?.reveal(openId);
    }, 150);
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
    grid.current?.willMove();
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

  const [confirmDelete, setConfirmDelete] = useState(false);
  const deleteSelected = async () => {
    setConfirmDelete(false);
    const ids = selectedItems.map((item) => item.id);
    const result = await bulkDeleteMedia(ids);
    if (result.success) removeIds(ids);
    else setNotice(result.error ?? "Couldn't delete those");
  };

  const downloadSelected = async () => {
    if (selectedItems.length > 25) {
      setNotice("25 at a time, please.");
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
    onItems: (update) => {
      grid.current?.willMove();
      setItems(update);
    },
    onResync: resyncLive,
    enabled: !pickMode && !jumped,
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
  // Months only line up with an unfiltered, newest-first list.
  const canJump =
    !faceIds &&
    view.order === "desc" &&
    view.sort !== "likes" &&
    Object.keys(view.filters).length === 0;

  return (
    <div className="px-1 sm:px-2">
      {lead}
      {toolSlot && controls && !pickMode && (shown.length > 0 || faceIds)
        ? createPortal(
            <>
              {(faceEventId || faceAll) && viewer ? (
                <button
                  type="button"
                  title={faceIds ? "Show all photos" : "Photos that include me"}
                  aria-pressed={Boolean(faceIds)}
                  onClick={() => {
                    if (!faceIds) {
                      setFaceUsed(true);
                      setFaceOpen(true);
                    }
                    // Global search swapped the items out, so reload them.
                    else if (faceEventId) {
                      grid.current?.willMove();
                      setFaceIds(null);
                    } else void reload(view);
                  }}
                  className={cn(
                    "flex h-10 min-w-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-full text-sm font-semibold transition-colors xl:px-3",
                    faceIds
                      ? "bg-ink text-outline"
                      : "text-ink-2 hover:bg-raised hover:text-ink",
                  )}
                >
                  <IconFaceId size={21} stroke={2} />
                  <span className="max-xl:sr-only">Includes me</span>
                </button>
              ) : null}
              <ViewMenu
                sort={view.sort}
                order={view.order}
                onChange={(sort, nextOrder) =>
                  applyView({ ...view, sort, order: nextOrder })
                }
                scope={scope}
                source={dateSource}
                canJump={canJump}
                jumped={jumped}
                onJump={jumpTo}
                onResize={(step) => grid.current?.resize(step)}
              />
            </>,
            toolSlot,
          )
        : null}

      {selecting && !pickMode && !openId ? (
        <div
          data-selection-dock
          role="toolbar"
          aria-label="Selected photos"
          className="fixed inset-x-0 bottom-[max(0.75rem,var(--safe-bottom))] z-40 flex justify-center px-3"
        >
          <div className="selection-dock flex h-16 items-center gap-1 rounded-full bg-raised pl-2 pr-2.5 text-ink shadow-[0_16px_40px_-6px_rgb(0_0_0/0.9)] sm:gap-2">
            <IconButton
              label="Clear selection"
              onClick={() => setSelected(new Set())}
            >
              <IconX size={22} stroke={3} />
            </IconButton>
            <PickedStack
              items={selectedItems}
              order={selected}
              getThumb={(id) => grid.current?.element(id) ?? null}
            />
            <p className="whitespace-nowrap pr-2 text-[15px] font-semibold sm:pr-4">
              <span
                key={selected.size}
                className="animate-roll inline-block tabular-nums"
              >
                {selected.size}
              </span>{" "}
              selected
            </p>
            <Button onClick={downloadSelected} aria-label="Download">
              <IconDownload size={18} stroke={2.5} />
              <span className="hidden sm:inline">Download</span>
            </Button>
            {viewer?.isAdmin ? (
              <Button
                onClick={() => setOwnerOpen(true)}
                aria-label="Change owner"
              >
                <IconUserEdit size={18} stroke={2.5} />
                <span className="hidden sm:inline">Change owner</span>
              </Button>
            ) : null}
            {canDeleteAll ? (
              <Button
                variant="danger"
                onClick={() => setConfirmDelete(true)}
                aria-label="Delete"
              >
                <IconTrash size={18} stroke={2.5} />
                <span className="hidden sm:inline">Delete</span>
              </Button>
            ) : null}
          </div>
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
          showAlbum={showAlbum}
          selecting={selecting}
          selected={pickMode ? pickMode.marked : selected}
          activeId={openId ?? ghostId}
          onOpen={pickMode ? (item) => pickMode.onPick(item, shown) : open}
          onToggle={pickMode ? (item) => pickMode.onPick(item, shown) : toggle}
          onNearEnd={loadMore}
        />
      )}

      {loading ? (
        <div className="flex justify-center py-8">
          <LoadingSpinner size="lg" />
        </div>
      ) : null}

      {openId ? (
        <Lightbox
          items={lightboxItems}
          currentId={openId}
          origin={origin}
          openedByKey={openedByKey}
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

      {faceUsed && (faceEventId || faceAll) && viewer ? (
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
                setNotice("Couldn't find you in here.");
                return;
              }
              grid.current?.willMove();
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
            grid.current?.willMove();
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

      <ConfirmModal
        isOpen={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => void deleteSelected()}
        title={
          selected.size === 1
            ? "Delete this photo?"
            : `Delete ${selected.size} photos?`
        }
        message="You can't get it back."
        confirmText="Delete"
        timerSeconds={0}
      />

      {notice ? (
        <output className="fixed inset-x-0 bottom-24 z-50 flex justify-center px-4">
          <span className="animate-pop rounded-full bg-ink px-5 py-2.5 text-[15px] font-bold text-outline shadow-xl">
            {notice}
          </span>
        </output>
      ) : null}
    </div>
  );
}
