import type { MediaItem } from "@/types/media";

export type Tile = { item: MediaItem; x: number; w: number };
export type Block =
  | {
      type: "header";
      y: number;
      h: number;
      key: string;
      label: string;
      album?: { name: string; slug: string };
    }
  | { type: "row"; y: number; h: number; tiles: Tile[] };

export const HEADER_HEIGHT = 40;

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
  if (width < 520) return 124;
  if (width < 900) return 190;
  if (width < 1500) return 248;
  return 290;
}

/**
 * Keeps each album's photos from one day together. Two events on the same
 * weekend would otherwise shuffle into each other photo by photo.
 */
export function clusterByAlbum(
  items: MediaItem[],
  dateSource: "taken" | "uploaded" = "taken",
) {
  const result: MediaItem[] = [];
  let day = "";
  let groups = new Map<string, MediaItem[]>();
  const flush = () => {
    for (const group of groups.values()) result.push(...group);
    groups = new Map();
  };
  for (const item of items) {
    const key = dayKey(mediaDate(item, dateSource));
    if (key !== day) flush();
    day = key;
    const album = item.event?.id ?? "";
    const group = groups.get(album);
    if (group) group.push(item);
    else groups.set(album, [item]);
  }
  flush();
  return result;
}

/** What sits under one heading: a day, or an album's part of it. */
export function clusterKey(
  item: MediaItem,
  options: { showAlbum?: boolean; dateSource?: "taken" | "uploaded" },
) {
  const album = options.showAlbum ? item.event?.id : undefined;
  return `${dayKey(mediaDate(item, options.dateSource))}-${album ?? ""}`;
}

/**
 * Google-Photos-style justified rows, grouped by day. Every row is scaled so
 * the tiles exactly fill the container width; the last row of a day keeps its
 * natural height, unless it is nearly full anyway.
 */
export function layoutBlocks(
  items: MediaItem[],
  width: number,
  options: {
    gap: number;
    grouped: boolean;
    /** Name the album next to the date; off inside an album. */
    showAlbum?: boolean;
    dateSource?: "taken" | "uploaded";
    /** Bigger or smaller photos than usual. */
    scale?: number;
  },
): { blocks: Block[]; height: number } {
  const { gap, grouped } = options;
  const target = targetRowHeight(width) * (options.scale ?? 1);
  const blocks: Block[] = [];
  let y = 0;
  let row: MediaItem[] = [];
  let aspectSum = 0;

  const flush = (full: boolean) => {
    if (row.length === 0) return;
    const gaps = gap * (row.length - 1);
    const justify = full || aspectSum * target + gaps >= width * 0.8;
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

  let current = "";
  for (const item of items) {
    if (grouped) {
      const date = mediaDate(item, options.dateSource);
      const album = options.showAlbum ? item.event : undefined;
      const key = clusterKey(item, options);
      if (key !== current) {
        flush(false);
        current = key;
        blocks.push({
          type: "header",
          y,
          h: HEADER_HEIGHT,
          key,
          label: dayLabel(date),
          album: album ? { name: album.name, slug: album.slug } : undefined,
        });
        y += HEADER_HEIGHT;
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
