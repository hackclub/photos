"use client";

import { IconCheck, IconPlayerPlayFilled } from "@tabler/icons-react";
import {
  forwardRef,
  memo,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import OnDemandVideoThumb from "@/components/media/OnDemandVideoThumb";
import { useConstrainedImages } from "@/components/providers/ImageBudgetProvider";
import { cn } from "@/lib/cn";
import type { MediaItem } from "@/types/media";
import {
  type Block,
  dayLabel,
  firstVisibleBlock,
  layoutBlocks,
  mediaDate,
} from "./layout";
import { Photo } from "./Photo";

export type JustifiedGridHandle = {
  /** Scroll so the photo is on screen (it may be virtualized away). */
  reveal: (id: string) => void;
  /** The on-screen element of a photo, if it is currently rendered. */
  element: (id: string) => HTMLElement | null;
};

type Props = {
  items: MediaItem[];
  grouped?: boolean;
  hideFirstHeader?: boolean;
  dateSource?: "taken" | "uploaded";
  gap?: number;
  selecting: boolean;
  selected: ReadonlySet<string>;
  onOpen: (item: MediaItem) => void;
  onToggle: (item: MediaItem, shiftKey: boolean) => void;
  onNearEnd?: () => void;
  activeId?: string | null;
  onDayChange?: (label: string | null) => void;
};

function formatDuration(seconds?: number | null) {
  if (!seconds) return null;
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

const TileView = memo(function TileView({
  item,
  x,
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
      className="group absolute top-0 cursor-pointer overflow-hidden rounded-[3px]"
      style={{
        transform: `translateX(${x}px)`,
        width: w,
        height: h,
        visibility: hidden ? "hidden" : "visible",
      }}
    >
      <div
        className={cn(
          "size-full transition-transform duration-150 ease-out",
          isSelected && "scale-[0.86] rounded-[6px]",
        )}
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
      </div>

      {isVideo ? (
        <div className="pointer-events-none absolute bottom-1.5 right-1.5 flex items-center gap-1 rounded-full bg-black/65 px-1.5 py-0.5 text-[11px] font-medium text-white">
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
          "absolute left-1.5 top-1.5 flex size-6 items-center justify-center rounded-full border-2 transition-opacity",
          isSelected
            ? "border-accent bg-accent text-white opacity-100"
            : "border-white/90 bg-black/30 text-transparent opacity-0 group-hover:opacity-100",
          selecting && !isSelected && "opacity-100",
        )}
      >
        <IconCheck size={14} stroke={3} />
      </button>
    </div>
  );
});

export const JustifiedGrid = forwardRef<JustifiedGridHandle, Props>(
  function JustifiedGrid(
    {
      items,
      grouped = true,
      hideFirstHeader = false,
      dateSource = "taken",
      gap = 4,
      selecting,
      selected,
      onOpen,
      onToggle,
      onNearEnd,
      activeId,
      onDayChange,
    },
    ref,
  ) {
    const constrained = useConstrainedImages();
    const container = useRef<HTMLDivElement | null>(null);
    const [width, setWidth] = useState(0);
    const [view, setView] = useState({ top: 0, height: 900 });

    useLayoutEffect(() => {
      const node = container.current;
      if (!node) return;
      setWidth(Math.floor(node.clientWidth));
      const observer = new ResizeObserver(() =>
        setWidth(Math.floor(node.clientWidth)),
      );
      observer.observe(node);
      return () => observer.disconnect();
    }, []);

    const { blocks, height } = useMemo(
      () =>
        width > 0
          ? layoutBlocks(items, width, {
              gap,
              grouped,
              hideFirstHeader,
              dateSource,
            })
          : { blocks: [] as Block[], height: 0 },
      [items, width, gap, grouped, hideFirstHeader, dateSource],
    );

    // Track the viewport relative to the grid, once per frame.
    useEffect(() => {
      let frame = 0;
      const measure = () => {
        frame = 0;
        const node = container.current;
        if (!node) return;
        const rect = node.getBoundingClientRect();
        setView({ top: -rect.top, height: window.innerHeight });
      };
      const schedule = () => {
        if (!frame) frame = requestAnimationFrame(measure);
      };
      measure();
      window.addEventListener("scroll", schedule, { passive: true });
      window.addEventListener("resize", schedule);
      return () => {
        window.removeEventListener("scroll", schedule);
        window.removeEventListener("resize", schedule);
        if (frame) cancelAnimationFrame(frame);
      };
    }, []);

    const overscan = view.height * (constrained ? 0.4 : 1.5);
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

    useEffect(() => {
      if (!onDayChange) return;
      let label =
        grouped && items[0] ? dayLabel(mediaDate(items[0], dateSource)) : null;
      const top = view.top + 96; // global header + compact sticky toolbar
      for (let i = firstVisibleBlock(blocks, top); i >= 0; i--) {
        const block = blocks[i];
        if (block?.type === "header" && block.y <= top) {
          label = block.label;
          break;
        }
      }
      onDayChange(label);
    }, [blocks, view.top, items, grouped, dateSource, onDayChange]);

    const indexById = useMemo(() => {
      const map = new Map<string, number>();
      blocks.forEach((block, index) => {
        if (block.type === "row") {
          for (const tile of block.tiles) map.set(tile.item.id, index);
        }
      });
      return map;
    }, [blocks]);

    useImperativeHandle(
      ref,
      () => ({
        reveal(id) {
          const node = container.current;
          const index = indexById.get(id);
          if (!node || index === undefined) return;
          const block = blocks[index];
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
      }),
      [blocks, indexById],
    );

    return (
      <div
        ref={container}
        className="relative w-full"
        style={{ height }}
        data-grid
      >
        {visible.map((block) => {
          if (block.type === "header") {
            return (
              <h2
                key={`h-${block.key}`}
                className="absolute left-0 flex items-end pb-2 text-[13px] font-medium text-ink-2"
                style={{ top: block.y, height: block.h, paddingLeft: 2 }}
              >
                {block.label}
              </h2>
            );
          }
          return (
            <div
              key={`r-${block.tiles[0].item.id}`}
              className="absolute left-0 w-full"
              style={{ top: block.y, height: block.h }}
            >
              {block.tiles.map((tile) => (
                <TileView
                  key={tile.item.id}
                  item={tile.item}
                  x={tile.x}
                  w={tile.w}
                  h={block.h}
                  selecting={selecting}
                  isSelected={selected.has(tile.item.id)}
                  hidden={activeId === tile.item.id}
                  eager={block.y < 900}
                  onOpen={onOpen}
                  onToggle={onToggle}
                />
              ))}
            </div>
          );
        })}
      </div>
    );
  },
);
