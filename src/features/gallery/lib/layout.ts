import type { MediaItem } from "@/lib/media-types";

export type Tile = {
  item: MediaItem;
  x: number;
  /** From the top of the wall, like the row it's in. */
  y: number;
  w: number;
  h: number;
};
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
  // Keep panoramas and slivers from blowing up a row. Phone screenshots fit.
  return Math.min(3, Math.max(0.42, raw));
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

type Spot = { x: number; y: number; w: number; h: number };

/**
 * Lays out one day of photos, given their proportions. In plain rows an upright
 * photo ends up less than half as big as a sideways one, so it stands two rows
 * tall instead, with the sideways ones in two rows next to it. Every row ends
 * flush with the edge, and nothing is cropped.
 *
 * With `ends` off there are more photos to come, so it stops while it can still
 * be sure. Also runs as text in the page (see early-wall.ts), so it can't use
 * anything from outside itself.
 */
export function arrange(
  ratios: number[],
  width: number,
  gap: number,
  target: number,
  ends: boolean,
) {
  const rows: { y: number; h: number; from: number; spots: Spot[] }[] = [];
  const total = ratios.length;
  const look = Math.min(40, Math.ceil((width / target) * 2.2) + 2);
  const upright = (ratio: number) => ratio < 0.9;
  let y = 0;
  let from = 0;
  while (from < total && (ends || from + look <= total)) {
    // How a plain row would go.
    let sum = 0;
    let to = from;
    let talls = 0;
    let goal = target;
    let full = false;
    while (to < total && !full) {
      sum += ratios[to];
      if (upright(ratios[to])) talls++;
      to++;
      // Nothing but upright ones: the whole row can be taller.
      goal = talls === to - from ? target * 1.5 : target;
      full = sum * goal + gap * (to - from - 1) >= width;
    }

    // An upright one next to sideways ones: look for the neatest two rows.
    let best: { cost: number; to: number; split: number; h: number } | null =
      null;
    if (talls > 0 && talls < to - from) {
      const flat: number[] = [];
      let tall = 0;
      let count = 0;
      for (let end = from; end < Math.min(total, from + look); end++) {
        if (upright(ratios[end])) {
          tall += ratios[end];
          count++;
        } else flat.push(ratios[end]);
        if (count === 0 || flat.length < 2) continue;
        let all = 0;
        for (const ratio of flat) all += ratio;
        let top = 0;
        for (let split = 1; split < flat.length; split++) {
          top += flat[split - 1];
          const low = all - top;
          const gapsTop = gap * (split - 1);
          const gapsLow = gap * (flat.length - split - 1);
          const both = 1 / top + 1 / low;
          const h =
            ((width - count * gap) * both -
              gapsTop / top -
              gapsLow / low +
              gap) /
            (1 + tall * both);
          const rest = width - count * gap - tall * h;
          const a = (rest - gapsTop) / top;
          const b = (rest - gapsLow) / low;
          if (Math.min(a, b) < target * 0.68 || Math.max(a, b) > target * 1.5) {
            continue;
          }
          const cost =
            Math.abs(Math.log(a / target)) + Math.abs(Math.log(b / target));
          if (!best || cost < best.cost) best = { cost, to: end + 1, split, h };
        }
      }
    }

    const spots: Spot[] = [];
    let height: number;
    if (best) {
      height = best.h;
      const left: number[] = [];
      const right: number[] = [];
      const flat: number[] = [];
      let flats = 0;
      for (let i = from; i < best.to; i++) if (!upright(ratios[i])) flats++;
      for (let i = from; i < best.to; i++) {
        if (!upright(ratios[i])) flat.push(i);
        // It stands on the side it's closest to, so the order about holds.
        else if (flat.length * 2 < flats) left.push(i);
        else right.push(i);
      }
      let x = 0;
      for (const i of left) {
        const w = ratios[i] * height;
        spots[i - from] = { x, y, w, h: height };
        x += w + gap;
      }
      let edge = width;
      for (const i of right.reverse()) {
        const w = ratios[i] * height;
        edge -= w;
        spots[i - from] = { x: edge, y, w, h: height };
        edge -= gap;
      }
      let down = y;
      for (const row of [flat.slice(0, best.split), flat.slice(best.split)]) {
        let sides = 0;
        for (const i of row) sides += ratios[i];
        const h = (edge - x - gap * (row.length - 1)) / sides;
        let along = x;
        for (const i of row) {
          spots[i - from] = { x: along, y: down, w: ratios[i] * h, h };
          along += ratios[i] * h + gap;
        }
        down += h + gap;
      }
      to = best.to;
    } else {
      const gaps = gap * (to - from - 1);
      const fit = (width - gaps) / sum;
      // The last row keeps its size, unless it's nearly full anyway.
      height =
        full || sum * goal + gaps >= width * 0.8 ? fit : Math.min(goal, fit);
      let x = 0;
      for (let i = from; i < to; i++) {
        const w = ratios[i] * height;
        spots.push({ x, y, w, h: height });
        x += w + gap;
      }
    }
    rows.push({ y, h: height, from, spots });
    y += height + gap;
    from = to;
  }
  return { rows, height: y };
}

/** The whole wall: every day (or album's part of one) under its heading. */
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
  let group: MediaItem[] = [];

  const flush = () => {
    const { rows, height } = arrange(
      group.map(aspectOf),
      width,
      gap,
      target,
      true,
    );
    for (const row of rows) {
      blocks.push({
        type: "row",
        y: y + row.y,
        h: row.h,
        tiles: row.spots.map((spot, i) => ({
          ...spot,
          y: y + spot.y,
          item: group[row.from + i],
        })),
      });
    }
    y += height;
    group = [];
  };

  let current = "";
  for (const item of items) {
    if (grouped) {
      const key = clusterKey(item, options);
      if (key !== current) {
        flush();
        current = key;
        const album = options.showAlbum ? item.event : undefined;
        blocks.push({
          type: "header",
          y,
          h: HEADER_HEIGHT,
          key,
          label: dayLabel(mediaDate(item, options.dateSource)),
          album: album ? { name: album.name, slug: album.slug } : undefined,
        });
        y += HEADER_HEIGHT;
      }
    }
    group.push(item);
  }
  flush();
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
