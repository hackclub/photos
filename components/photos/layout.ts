import type { MediaItem } from "@/types/media";

export type Tile = { item: MediaItem; x: number; w: number };
export type Block =
  | { type: "header"; y: number; h: number; label: string; key: string }
  | { type: "row"; y: number; h: number; tiles: Tile[] };

export const HEADER_HEIGHT = 32;

export function mediaDate(
  item: MediaItem,
  source: "taken" | "uploaded" = "taken",
) {
  return new Date(
    source === "uploaded" ? item.uploadedAt : (item.takenAt ?? item.uploadedAt),
  );
}

// Capture times are stored as the camera's local clock, so render them as-is.
const dayFormat = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const dayYearFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

export function dayKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function dayLabel(date: Date) {
  const now = new Date();
  return date.getUTCFullYear() === now.getUTCFullYear()
    ? dayFormat.format(date)
    : dayYearFormat.format(date);
}

export function aspectOf(item: MediaItem) {
  const raw =
    item.width && item.height
      ? item.width / item.height
      : item.mimeType.startsWith("video/")
        ? 16 / 9
        : 3 / 2;
  // Keep panoramas and slivers from blowing up a row.
  return Math.min(3, Math.max(0.5, raw));
}

export function targetRowHeight(width: number) {
  if (width < 520) return 112;
  if (width < 900) return 160;
  if (width < 1500) return 200;
  return 232;
}

/**
 * Google-Photos-style justified rows, grouped by day. Every row is scaled so
 * the tiles exactly fill the container width; the last row of a day keeps its
 * natural height instead of stretching.
 */
export function layoutBlocks(
  items: MediaItem[],
  width: number,
  options: {
    gap: number;
    grouped: boolean;
    hideFirstHeader?: boolean;
    dateSource?: "taken" | "uploaded";
  },
): { blocks: Block[]; height: number } {
  const { gap, grouped } = options;
  const target = targetRowHeight(width);
  const blocks: Block[] = [];
  let y = 0;
  let row: MediaItem[] = [];
  let aspectSum = 0;

  const flush = (justify: boolean) => {
    if (row.length === 0) return;
    const gaps = gap * (row.length - 1);
    let h = justify ? (width - gaps) / aspectSum : target;
    if (!justify) h = Math.min(target, (width - gaps) / aspectSum);
    const tiles: Tile[] = [];
    let x = 0;
    for (const item of row) {
      const w = aspectOf(item) * h;
      tiles.push({ item, x, w });
      x += w + gap;
    }
    blocks.push({ type: "row", y, h, tiles });
    y += h + gap;
    row = [];
    aspectSum = 0;
  };

  let currentDay = "";
  for (const item of items) {
    if (grouped) {
      const date = mediaDate(item, options.dateSource);
      const key = dayKey(date);
      if (key !== currentDay) {
        flush(false);
        const omitHeader = options.hideFirstHeader && !currentDay;
        currentDay = key;
        if (!omitHeader) {
          blocks.push({
            type: "header",
            y,
            h: HEADER_HEIGHT,
            label: dayLabel(date),
            key,
          });
          y += HEADER_HEIGHT;
        }
      }
    }
    row.push(item);
    aspectSum += aspectOf(item);
    const gaps = gap * (row.length - 1);
    if (aspectSum * target + gaps >= width) flush(true);
  }
  flush(false);
  return { blocks, height: Math.max(0, y - gap) };
}

export function firstVisibleBlock(blocks: Block[], top: number) {
  let lo = 0;
  let hi = blocks.length - 1;
  let result = blocks.length;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (blocks[mid].y + blocks[mid].h >= top) {
      result = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  return result;
}
