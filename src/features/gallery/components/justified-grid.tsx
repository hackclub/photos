"use client";

import { IconCheck, IconPlayerPlayFilled } from "@tabler/icons-react";
import Link from "next/link";
import {
  forwardRef,
  memo,
  startTransition,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { flushSync } from "react-dom";
import { useConstrainedImages } from "@/components/layout/image-budget-provider";
import { scrolling, takeOver } from "@/components/motion/flights";
import {
  useFlights,
  useReflow,
  useTable,
} from "@/components/motion/use-flights";
import { earlyItems, earlyScript } from "@/features/gallery/lib/early-wall";
import {
  type Block,
  firstVisibleBlock,
  layoutBlocks,
  type Tile,
} from "@/features/gallery/lib/layout";
import {
  PHOTO_SIZES,
  setPhotoSize,
  usePhotoSize,
} from "@/features/gallery/lib/photo-size";
import { usePinch } from "@/features/lightbox/lib/use-pinch";
import { cn } from "@/lib/cn";
import type { MediaItem } from "@/lib/media-types";
import OnDemandVideoThumb from "./on-demand-video-thumb";
import { Photo } from "./photo";

export type JustifiedGridHandle = {
  /** Scroll so the photo is on screen (it may be virtualized away). */
  reveal: (id: string) => void;
  /** The on-screen element of a photo, if it is currently rendered. */
  element: (id: string) => HTMLElement | null;
  /** Call right before changing the items: photos glide to their new spots. */
  willMove: () => void;
  /** One step bigger (1) or smaller (-1). */
  resize: (step: number) => void;
};

type Props = {
  items: MediaItem[];
  grouped?: boolean;
  /** Say which album photos belong to. */
  showAlbum?: boolean;
  dateSource?: "taken" | "uploaded";
  gap?: number;
  selecting: boolean;
  selected: ReadonlySet<string>;
  onOpen: (item: MediaItem) => void;
  onToggle: (item: MediaItem, shiftKey: boolean) => void;
  onNearEnd?: () => void;
  activeId?: string | null;
};

function formatDuration(seconds?: number | null) {
  if (!seconds) return null;
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

const SCROLL_STEP = 240;
/**
 * How wide the last wall was. The next page almost always matches, so its
 * photos are laid out in the very first render instead of the second.
 */
let lastWidth = 0;
const never = () => () => {};

const TileView = memo(function TileView({
  item,
  x,
  y,
  w,
  h,
  selecting,
  isSelected,
  hidden,
  eager,
  onOpen,
  onToggle,
}: {
  item: MediaItem;
  x: number;
  y: number;
  w: number;
  h: number;
  selecting: boolean;
  isSelected: boolean;
  hidden: boolean;
  eager: boolean;
  onOpen: (item: MediaItem) => void;
  onToggle: (item: MediaItem, shiftKey: boolean) => void;
}) {
  const press = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);
  const duration = item.mimeType.startsWith("video/")
    ? formatDuration(item.duration)
    : null;
  const isVideo = item.mimeType.startsWith("video/");

  const clearPress = () => {
    if (press.current) clearTimeout(press.current);
    press.current = null;
  };

  return (
    // biome-ignore lint/a11y/useSemanticElements: tile contains nested controls
    <div
      role="button"
      tabIndex={0}
      data-photo-id={item.id}
      data-arrive={item.id}
      data-home={item.event ? `/events/${item.event.slug}` : undefined}
      data-fly={`photo:${item.id}`}
      data-lean
      aria-label={item.caption || item.filename}
      onClick={(event) => {
        if (longPressed.current) {
          longPressed.current = false;
          return;
        }
        if (selecting || event.shiftKey) onToggle(item, event.shiftKey);
        else onOpen(item);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") onOpen(item);
        if (event.key === " ") {
          event.preventDefault();
          onToggle(item, event.shiftKey);
        }
      }}
      onPointerDown={(event) => {
        if (event.pointerType !== "touch") return;
        longPressed.current = false;
        press.current = setTimeout(() => {
          longPressed.current = true;
          onToggle(item, false);
        }, 450);
      }}
      onPointerUp={clearPress}
      onPointerLeave={clearPress}
      onPointerMove={clearPress}
      onContextMenu={(event) => {
        if (longPressed.current) event.preventDefault();
      }}
      className="print-tile group absolute cursor-pointer rounded-[4px]"
      style={
        {
          left: x,
          top: y,
          width: w,
          height: h,
          visibility: hidden ? "hidden" : "visible",
        } as React.CSSProperties
      }
    >
      <div
        data-picked={isSelected || undefined}
        className="print relative size-full overflow-hidden rounded-[4px]"
      >
        {isVideo && !item.thumbnailUrl ? (
          <div className="relative size-full bg-raised">
            <OnDemandVideoThumb mediaId={item.id} className="size-full" />
          </div>
        ) : (
          <Photo
            src={item.thumbnailUrl}
            largeSrc={
              item.mimeType.startsWith("image/") ? item.thumbnailLargeUrl : null
            }
            sizes={`${Math.ceil(w)}px`}
            alt={item.caption || item.filename}
            eager={eager}
            color={item.color}
            blurDataURL={item.blurDataURL}
            className="size-full"
          />
        )}

        {isVideo ? (
          <div className="pointer-events-none absolute bottom-1.5 right-1.5 flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-xs font-semibold tabular-nums text-white">
            <IconPlayerPlayFilled size={10} />
            {duration}
          </div>
        ) : null}

        <button
          type="button"
          aria-label={isSelected ? "Deselect" : "Select"}
          aria-pressed={isSelected}
          onClick={(event) => {
            event.stopPropagation();
            onToggle(item, event.shiftKey);
          }}
          className={cn(
            "absolute left-1.5 top-1.5 flex size-6 items-center justify-center rounded-full border-2 border-white transition-[opacity,transform,background-color] duration-300 ease-spring hover:scale-110",
            isSelected
              ? "bg-ink text-outline opacity-100"
              : "bg-black/35 text-transparent opacity-0 group-hover:opacity-100 group-focus-within:opacity-100",
            selecting && !isSelected && "opacity-100",
          )}
        >
          {isSelected ? <IconCheck size={14} stroke={4} /> : null}
        </button>
      </div>
    </div>
  );
});

export const JustifiedGrid = forwardRef<JustifiedGridHandle, Props>(
  function JustifiedGrid(
    {
      items,
      grouped = true,
      showAlbum = false,
      dateSource = "taken",
      gap = 4,
      selecting,
      selected,
      onOpen,
      onToggle,
      onNearEnd,
      activeId,
    },
    ref,
  ) {
    const constrained = useConstrainedImages();
    const container = useRef<HTMLDivElement | null>(null);
    const hydrated = useSyncExternalStore(
      never,
      () => true,
      () => false,
    );
    const [width, setWidth] = useState(() => (hydrated ? lastWidth : 0));
    const size = usePhotoSize();
    const scale = PHOTO_SIZES[size];
    const [view, setView] = useState({ top: 0, height: 900 });

    useLayoutEffect(() => {
      const node = container.current;
      if (!node) return;
      const early = new Map<string, number>();
      for (const tile of node.querySelectorAll<HTMLElement>("[data-early]")) {
        const time = tile.getAnimations()[0]?.currentTime;
        early.set(
          tile.dataset.early as string,
          typeof time === "number" ? time : Number.POSITIVE_INFINITY,
        );
      }
      takeOver(early);
      const measure = () => {
        lastWidth = Math.floor(node.clientWidth);
        setWidth(lastWidth);
      };
      measure();
      const observer = new ResizeObserver(measure);
      observer.observe(node);
      return () => observer.disconnect();
    }, []);

    const { blocks, height } = useMemo(
      () =>
        width > 0
          ? layoutBlocks(items, width, {
              gap,
              grouped,
              showAlbum,
              dateSource,
              scale,
            })
          : { blocks: [] as Block[], height: 0 },
      [items, width, gap, grouped, showAlbum, dateSource, scale],
    );

    // Track the viewport relative to the grid. Browsers send one scroll event a
    // frame, before anything has moved, which is the one moment that asking
    // where things are is free. Waiting for a frame puts it after the physics.
    useEffect(() => {
      const measure = () => {
        const node = container.current;
        if (!node) return;
        // Coarse steps: tiles are rendered well past the fold, so there is no
        // need to run React on every scrolled pixel.
        const top =
          Math.round(-node.getBoundingClientRect().top / SCROLL_STEP) *
          SCROLL_STEP;
        const next = window.innerHeight;
        setView((prev) =>
          prev.top === top && prev.height === next
            ? prev
            : { top, height: next },
        );
      };
      measure();
      window.addEventListener("scroll", measure, { passive: true });
      window.addEventListener("resize", measure);
      return () => {
        window.removeEventListener("scroll", measure);
        window.removeEventListener("resize", measure);
      };
    }, []);

    // Resizing scrolls so the photo under your fingers stays under them.
    const scrollTo = useRef<number | null>(null);
    useLayoutEffect(() => {
      if (scrollTo.current === null) return;
      window.scrollTo({ top: scrollTo.current, behavior: "instant" });
      scrollTo.current = null;
    });
    useFlights(container, width > 0);
    useTable(container, 24);
    const willMove = useReflow(container);

    const resize = useCallback(
      (step: number, point?: { x: number; y: number }) => {
        const node = container.current;
        const next = PHOTO_SIZES[size + step];
        if (!node || !next || width === 0) return;
        const at = point ?? {
          x: window.innerWidth / 2,
          y: window.innerHeight * 0.4,
        };
        willMove(at);
        node.style.scale = "";
        const top = node.getBoundingClientRect().top;
        const y = at.y - top;
        let shift = 0;
        const row = blocks
          .slice(firstVisibleBlock(blocks, y))
          .find((block) => block.type === "row");
        // At the very top, stay at the top.
        if (row?.type === "row" && window.scrollY > 40) {
          const away = (tile: Tile) =>
            Math.max(tile.x - at.x, at.x - tile.x - tile.w, 0) +
            Math.max(tile.y - y, y - tile.y - tile.h, 0);
          const tile = row.tiles.reduce((best, next) =>
            away(next) < away(best) ? next : best,
          );
          const layout = layoutBlocks(items, width, {
            gap,
            grouped,
            showAlbum,
            dateSource,
            scale: next,
          });
          const target = layout.blocks
            .flatMap((block) => (block.type === "row" ? block.tiles : []))
            .find(({ item }) => item.id === tile.item.id);
          if (target) {
            const part = Math.min(1, Math.max(0, (y - tile.y) / tile.h));
            shift = target.y + part * target.h - y;
          }
        }
        const from = window.scrollY;
        const to = Math.max(0, from + shift);
        // This scroll is ours, not someone reading down the page.
        const root = document.documentElement;
        root.dataset.resizing = "";
        setTimeout(() => delete root.dataset.resizing, 300);
        flushSync(() => {
          scrollTo.current = to;
          setView({ top: to - (top + from), height: window.innerHeight });
          setPhotoSize(size + step);
        });
      },
      [
        blocks,
        items,
        width,
        size,
        gap,
        grouped,
        showAlbum,
        dateSource,
        willMove,
      ],
    );
    usePinch(container, resize);

    const indexById = useMemo(() => {
      const map = new Map<string, number>();
      blocks.forEach((block, index) => {
        if (block.type === "row") {
          for (const tile of block.tiles) map.set(tile.item.id, index);
        }
      });
      return map;
    }, [blocks]);

    // Arrow keys walk the wall photo by photo, in all four directions.
    const onArrow = (event: React.KeyboardEvent) => {
      const id = (event.target as HTMLElement).dataset.photoId;
      const index = id ? indexById.get(id) : undefined;
      if (!id || index === undefined || event.metaKey || event.altKey) return;
      const row = blocks[index];
      if (row.type !== "row") return;
      const place = row.tiles.findIndex((tile) => tile.item.id === id);
      const tile = row.tiles[place];
      const rowFrom = (step: number) => {
        for (let i = index + step; blocks[i]; i += step) {
          const block = blocks[i];
          if (block.type === "row") return block.tiles;
        }
      };
      const middle = tile.x + tile.w / 2;
      /** The closest one above (-1) or below (1), past tall neighbours too. */
      const beyond = (step: number) => {
        let best: Tile | undefined;
        let least = Number.POSITIVE_INFINITY;
        for (const other of [...row.tiles, ...(rowFrom(step) ?? [])]) {
          const down =
            step > 0 ? other.y - tile.y - tile.h : tile.y - other.y - other.h;
          if (other === tile || down < 0) continue;
          const aside = Math.max(
            other.x - middle,
            middle - other.x - other.w,
            0,
          );
          const far = down * 2 + aside;
          if (far < least) {
            least = far;
            best = other;
          }
        }
        return best;
      };
      let next: Tile | undefined;
      if (event.key === "ArrowRight") {
        next = row.tiles[place + 1] ?? rowFrom(1)?.[0];
      } else if (event.key === "ArrowLeft") {
        next = row.tiles[place - 1] ?? rowFrom(-1)?.at(-1);
      } else if (event.key === "ArrowDown") next = beyond(1);
      else if (event.key === "ArrowUp") next = beyond(-1);
      else return;
      event.preventDefault();
      if (!next) return;
      const element = container.current?.querySelector<HTMLElement>(
        `[data-photo-id="${next.item.id}"]`,
      );
      element?.focus({ preventScroll: true });
      element?.scrollIntoView({ block: "nearest", behavior: scrolling() });
    };

    // Only what's on screen has to be there at once. The photos above and below
    // follow in small helpings, once nothing else is going on.
    const [reach, setReach] = useState(0.25);
    const furthest = constrained ? 0.5 : 1.5;
    useEffect(() => {
      if (reach >= furthest) return;
      const more = () =>
        startTransition(() =>
          setReach((now) => Math.min(furthest, now + (now < 0.5 ? 0.25 : 0.5))),
        );
      let idle = 0;
      const timer = setTimeout(
        () => {
          if (typeof requestIdleCallback === "undefined") more();
          else idle = requestIdleCallback(more, { timeout: 600 });
        },
        reach < 0.5 ? 750 : 120,
      );
      return () => {
        clearTimeout(timer);
        if (idle) cancelIdleCallback(idle);
      };
    }, [reach, furthest]);
    const overscan = view.height * reach;
    const start = firstVisibleBlock(blocks, view.top - overscan);
    const visible: Block[] = [];
    for (let i = start; i < blocks.length; i++) {
      if (blocks[i].y > view.top + view.height + overscan) break;
      visible.push(blocks[i]);
    }

    const nearEnd =
      height > 0 && view.top + view.height + view.height * 2 >= height;
    // biome-ignore lint/correctness/useExhaustiveDependencies: fire when we get near the end
    useEffect(() => {
      if (nearEnd) onNearEnd?.();
    }, [nearEnd, items.length]);

    useImperativeHandle(
      ref,
      () => ({
        reveal(id) {
          const node = container.current;
          const index = indexById.get(id);
          if (!node || index === undefined) return;
          const row = blocks[index];
          const block =
            (row.type === "row" &&
              row.tiles.find((tile) => tile.item.id === id)) ||
            row;
          const containerTop =
            node.getBoundingClientRect().top + window.scrollY;
          const top = containerTop + block.y;
          const viewTop = window.scrollY;
          const viewBottom = viewTop + window.innerHeight;
          if (top < viewTop + 72 || top + block.h > viewBottom - 24) {
            window.scrollTo({
              top: top - (window.innerHeight - block.h) / 2,
              behavior: "instant",
            });
          }
        },
        element(id) {
          return (
            container.current?.querySelector<HTMLElement>(
              `[data-photo-id="${id}"]`,
            ) ?? null
          );
        },
        willMove: () => willMove(),
        resize: (step) => resize(step),
      }),
      [blocks, indexById, willMove, resize],
    );

    const early =
      width === 0 && !hydrated
        ? earlyScript(
            earlyItems(items, { grouped, showAlbum, dateSource }),
            gap,
          )
        : null;
    return (
      <div
        ref={container}
        className="relative w-full touch-pan-y"
        style={{ height }}
        onKeyDown={onArrow}
        data-grid
      >
        {early ? (
          <div
            className="absolute inset-x-0 top-0"
            suppressHydrationWarning
            // biome-ignore lint/security/noDangerouslySetInnerHtml: our own function, and JSON with "<" escaped
            dangerouslySetInnerHTML={{ __html: early }}
          />
        ) : null}
        {visible.map((block) => {
          if (block.type === "header") {
            return (
              <h2
                key={`h-${block.key}`}
                data-body
                className="absolute left-0 flex max-w-full items-end gap-3 whitespace-nowrap px-1.5 pb-2 text-sm font-semibold leading-tight text-ink"
                style={{ top: block.y, height: block.h }}
              >
                {block.label}
                {block.album ? (
                  <Link
                    href={`/events/${block.album.slug}`}
                    className="min-w-0 truncate font-medium text-ink-2 hover:text-ink hover:underline hover:underline-offset-4"
                  >
                    {block.album.name}
                  </Link>
                ) : null}
              </h2>
            );
          }
          // Keyed by photo, not by row: a photo that changes rows is still the
          // same element, so it can glide there.
          return block.tiles.map((tile) => (
            <TileView
              key={tile.item.id}
              item={tile.item}
              x={tile.x}
              y={tile.y}
              w={tile.w}
              h={tile.h}
              selecting={selecting}
              isSelected={selected.has(tile.item.id)}
              hidden={activeId === tile.item.id}
              eager={block.y < view.height}
              onOpen={onOpen}
              onToggle={onToggle}
            />
          ));
        })}
      </div>
    );
  },
);
