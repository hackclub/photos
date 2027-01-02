"use client";

import { IconFaceId } from "@tabler/icons-react";
import dynamic from "next/dynamic";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useViewer } from "@/components/layout/viewer-provider";
import { notify } from "@/components/ui/notify";
import { EmptyState } from "@/components/ui/page";
import { Spinner } from "@/components/ui/spinner";
import type { FoundMe } from "@/features/faces/components/includes-me-drawer";
import { clusterByAlbum } from "@/features/gallery/lib/layout";
import { useLibrary } from "@/features/gallery/lib/use-library";
import { useSelection } from "@/features/gallery/lib/use-selection";
import { Lightbox } from "@/features/lightbox/components/lightbox";
import { cn } from "@/lib/cn";
import type { LibraryFilters, LibraryScope } from "@/lib/library-filters";
import type { MediaItem } from "@/lib/media-types";
import { query } from "@/lib/query";
import { JustifiedGrid, type JustifiedGridHandle } from "./justified-grid";
import { SelectionDock } from "./selection-dock";
import { VIEW_TOOLS_ID, ViewMenu } from "./view-menu";

// Camera, QR codes and all: only for people who press "Includes me".
const IncludesMeDrawer = dynamic(
  () =>
    import("@/features/faces/components/includes-me-drawer").then(
      (module) => module.IncludesMeDrawer,
    ),
  { ssr: false },
);

const MOST_AT_ONCE = 60;

/** `?photo=<id>` in the address, so you can send someone what you're looking at. */
function syncUrl(id: string | null) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set("photo", id);
  else url.searchParams.delete("photo");
  window.history.replaceState(window.history.state, "", url);
}

/** Tapping a photo picks it (see "Blur me") instead of opening it. */
export type PickMode = {
  marked: ReadonlySet<string>;
  onPick: (item: MediaItem, all: MediaItem[]) => void;
};

export function PhotoLibrary({
  initial,
  scope,
  filters,
  faces,
  controls = true,
  grouped = true,
  openPhoto,
  empty,
  lead,
  pickMode,
}: {
  initial: { items: MediaItem[]; nextCursor: string | null };
  scope: LibraryScope;
  /** From a search. */
  filters?: LibraryFilters;
  /** Where "Includes me" looks: in every album, or in one. */
  faces?: "everywhere" | { eventId: string };
  /** Sorting and "Includes me" in the top bar. */
  controls?: boolean;
  grouped?: boolean;
  /** The photo to start with. */
  openPhoto?: string;
  empty: { title: string; description?: string; action?: ReactNode };
  /** The page's name and buttons, above the photos. */
  lead?: ReactNode;
  pickMode?: PickMode;
}) {
  const viewer = useViewer();
  const grid = useRef<JustifiedGridHandle>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [origin, setOrigin] = useState<DOMRect | null>(null);
  /** Opened by its address, and not on the wall yet. */
  const [extra, setExtra] = useState<MediaItem | null>(null);
  const [withMe, setWithMe] = useState<ReadonlySet<string> | null>(null);
  const [findingMe, setFindingMe] = useState(false);

  const library = useLibrary({
    scope,
    initial,
    filters,
    live: !pickMode && !withMe,
    onMove: () => grid.current?.willMove(),
    onReset: () => {
      selection.clear();
      setOpenId(null);
      setExtra(null);
      syncUrl(null);
    },
  });
  const { items, view, loading } = library;

  const showGroups = grouped && view.sort !== "likes";
  const showAlbum = scope.kind !== "event";
  const dateSource = view.sort === "uploaded" ? "uploaded" : "taken";
  const shown = useMemo(() => {
    const list = withMe ? items.filter((item) => withMe.has(item.id)) : items;
    return showGroups && showAlbum ? clusterByAlbum(list, dateSource) : list;
  }, [items, withMe, showGroups, showAlbum, dateSource]);
  const selection = useSelection(shown);
  const selecting = Boolean(pickMode) || selection.picked.size > 0;

  const remove = (ids: string[]) => {
    grid.current?.willMove();
    library.remove(ids);
    if (extra && ids.includes(extra.id)) setExtra(null);
    selection.clear();
  };

  // ---- one photo, big ------------------------------------------------
  const open = useCallback((item: MediaItem) => {
    setOrigin(grid.current?.element(item.id)?.getBoundingClientRect() ?? null);
    setOpenId(item.id);
    syncUrl(item.id);
  }, []);
  const close = () => {
    if (openId) grid.current?.reveal(openId);
    setOpenId(null);
    setOrigin(null);
    syncUrl(null);
  };
  // Flicking through them fast shouldn't wait for any of this.
  useEffect(() => {
    if (!openId) return;
    const timer = setTimeout(() => {
      syncUrl(openId);
      // Keep its place on screen, so it can fly back there.
      grid.current?.reveal(openId);
    }, 150);
    return () => clearTimeout(timer);
  }, [openId]);

  const openLinked = useEffectEvent(async (id: string) => {
    if (!items.some((item) => item.id === id)) {
      const [item] = await query("photos", [id]).catch(() => []);
      if (!item) return;
      setExtra(item);
    }
    setOpenId(id);
  });
  useEffect(() => {
    if (openPhoto) void openLinked(openPhoto);
  }, [openPhoto]);

  // ---- only photos with you in them ----------------------------------
  const showMatches = async ({ ids }: FoundMe) => {
    setFindingMe(false);
    if (faces === "everywhere") {
      const chunks = Array.from(
        { length: Math.ceil(ids.length / MOST_AT_ONCE) },
        (_, at) => ids.slice(at * MOST_AT_ONCE, (at + 1) * MOST_AT_ONCE),
      );
      const found = await Promise.all(
        chunks.map((chunk) => query("photos", chunk)),
      ).catch(() => []);
      if (found.flat().length === 0)
        return notify("Couldn't find you in here.");
      library.show(found.flat());
    } else await library.all();
    setWithMe(new Set(ids));
  };
  const showEveryone = () => {
    grid.current?.willMove();
    setWithMe(null);
    // The wall only has photos of you, so get the rest back.
    if (faces === "everywhere") void library.restart(view);
  };

  const canJump =
    !withMe &&
    view.order === "desc" &&
    view.sort !== "likes" &&
    Object.keys(view.filters).length === 0;
  const onPick =
    pickMode && ((item: MediaItem) => pickMode.onPick(item, shown));

  return (
    <div className="px-1 sm:px-2">
      {lead}
      {controls && !pickMode && (shown.length > 0 || withMe) ? (
        <TopBarTools>
          {faces && viewer ? (
            <button
              type="button"
              title={withMe ? "Show all photos" : "Photos that include me"}
              aria-pressed={Boolean(withMe)}
              onClick={() => (withMe ? showEveryone() : setFindingMe(true))}
              className="flex h-10 min-w-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-full text-sm font-semibold text-ink-2 transition-colors hover:bg-raised hover:text-ink aria-pressed:bg-ink aria-pressed:text-outline xl:px-3"
            >
              <IconFaceId size={21} stroke={2} />
              <span className="max-xl:sr-only">Includes me</span>
            </button>
          ) : null}
          <ViewMenu
            library={library}
            scope={scope}
            canJump={canJump}
            onResize={(step) => grid.current?.resize(step)}
          />
        </TopBarTools>
      ) : null}

      {shown.length === 0 && !loading ? (
        <EmptyState {...empty} />
      ) : (
        <JustifiedGrid
          ref={grid}
          items={shown}
          grouped={showGroups}
          dateSource={dateSource}
          showAlbum={showAlbum}
          selecting={selecting}
          selected={pickMode?.marked ?? selection.picked}
          activeId={openId}
          onOpen={onPick ?? open}
          onToggle={onPick ?? selection.toggle}
          onNearEnd={library.more}
        />
      )}
      <div
        className={cn(
          "flex h-28 items-center justify-center",
          !loading && "hidden",
        )}
      >
        <Spinner size="lg" />
      </div>

      {selecting && !pickMode && !openId ? (
        <SelectionDock
          selection={selection}
          getThumb={(id) => grid.current?.element(id) ?? null}
          onDeleted={remove}
        />
      ) : null}

      {openId ? (
        <Lightbox
          items={
            extra && !shown.some((item) => item.id === extra.id)
              ? [extra, ...shown]
              : shown
          }
          currentId={openId}
          origin={origin}
          getThumb={(id) => grid.current?.element(id) ?? null}
          onChange={setOpenId}
          onClose={close}
          onNearEnd={library.more}
          onDeleted={(id) => remove([id])}
          onPatched={(id, changes) => {
            library.patch(id, changes);
            setExtra((now) => (now?.id === id ? { ...now, ...changes } : now));
          }}
        />
      ) : null}

      {faces && findingMe ? (
        <IncludesMeDrawer
          eventId={faces === "everywhere" ? undefined : faces.eventId}
          onClose={() => setFindingMe(false)}
          onApply={showMatches}
        />
      ) : null}
    </div>
  );
}

/** Puts a gallery's own buttons in the top bar. */
function TopBarTools({ children }: { children: ReactNode }) {
  const [bar, setBar] = useState<HTMLElement | null>(null);
  useEffect(() => setBar(document.getElementById(VIEW_TOOLS_ID)), []);
  return bar ? createPortal(children, bar) : null;
}
