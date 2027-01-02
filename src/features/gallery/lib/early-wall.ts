import { quirk, spring } from "@/components/motion/flights";
import type { MediaItem } from "@/lib/media-types";
import {
  arrange,
  aspectOf,
  clusterKey,
  dayLabel,
  HEADER_HEIGHT,
  mediaDate,
  targetRowHeight,
} from "./layout";
import { PHOTO_SIZES } from "./photo-size";

/**
 * The first screen of photos, there before the app is.
 *
 * On a slow phone the app takes seconds to load, and the wall can't be laid out
 * on the server because that doesn't know how wide the screen is. So the page
 * carries this one small function, which places the first photos and deals
 * them onto the table. The real wall takes over in the same spots, mid-air if
 * it has to be. `early-wall.test.mjs` checks that the two agree.
 */
export type EarlyItem = {
  id: string;
  ratio: number;
  src: string | null;
  large: string | null;
  color: string | null;
  /** Starts a new day: its name, and the album's. */
  day?: string;
  album?: string;
};
type Setup = {
  items: EarlyItem[];
  /** There are photos after these. */
  more: boolean;
  gap: number;
  header: number;
  sizes: number[];
};
type Helpers = {
  arrange: typeof arrange;
  target: (width: number) => number;
  spring: (t: number) => number;
  quirk: (key: string) => number;
};

/** Runs as text in the page: it can't use anything but its arguments. */
export function placeEarly(
  box: HTMLElement,
  setup: Setup,
  { arrange, target, spring, quirk }: Helpers,
  tries = 0,
) {
  const { items, more, gap, header, sizes } = setup;
  if (!box.isConnected) return;
  const width = Math.floor(box.clientWidth);
  if (!width) {
    // Still in the hidden part of the page.
    if (tries < 600) {
      requestAnimationFrame(() =>
        placeEarly(box, setup, { arrange, target, spring, quirk }, tries + 1),
      );
    }
    return;
  }
  let size = 1;
  try {
    size = sizes[Number(localStorage.getItem("photo-size") ?? 2)] || 1;
  } catch {}
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  // The same rule as ImageBudgetProvider, or photos would load twice.
  const small =
    nav.connection?.saveData === true ||
    (nav.deviceMemory !== undefined && nav.deviceMemory <= 4) ||
    (nav.deviceMemory === undefined && (nav.hardwareConcurrency || 2) <= 4);
  // The same as in jiggle.ts; this runs before any of that is there.
  const jiggle = document.documentElement.dataset.jiggle;
  const calm =
    jiggle === "none" ||
    jiggle === "little" ||
    matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wild = jiggle === "full" ? 1 : 0.45;
  const wide = window.innerWidth;
  const tall = window.innerHeight;
  const place = box.getBoundingClientRect();
  const height = target(width) * size;
  let y = 0;
  let group: EarlyItem[] = [];
  let dealt = 0;
  const flush = (ends: boolean) => {
    const { rows, height: taken } = arrange(
      group.map((item) => item.ratio),
      width,
      gap,
      height,
      ends,
    );
    for (const row of rows) {
      // A bit past the bottom is enough: the app is on its way.
      if (place.top + y + row.y > tall * 1.3) break;
      row.spots.forEach((spot, i) => {
        put(group[row.from + i], spot.x, y + spot.y, spot.w, spot.h);
      });
    }
    y += taken;
    group = [];
  };
  const put = (item: EarlyItem, x: number, y: number, w: number, h: number) => {
    const tile = document.createElement("div");
    tile.dataset.early = item.id;
    tile.style.cssText = `position:absolute;overflow:hidden;border-radius:4px;left:${x}px;top:${y}px;width:${w}px;height:${h}px;background:${item.color || "#242424"}`;
    if (item.src) {
      const img = new Image();
      img.style.cssText =
        "position:absolute;inset:0;width:100%;height:100%;object-fit:cover";
      img.alt = "";
      img.decoding = "async";
      img.fetchPriority = place.top + y < tall ? "high" : "low";
      if (item.large && !small) {
        img.sizes = `${Math.ceil(w)}px`;
        img.srcset = `${item.src} 320w, ${item.large} 720w`;
      }
      img.src = item.src;
      tile.appendChild(img);
    }
    box.appendChild(tile);
    // The same deal as in flights.ts.
    if (!calm && place.top + y < tall) {
      const cx = place.left + x + w / 2;
      const dx = (cx - wide / 2) * -0.65;
      const dy = tall + h - (place.top + y + h / 2);
      const far = Math.hypot(dx, dy) || 1;
      const bend = quirk(`${item.id}b`) * 90 * wild;
      const path: Keyframe[] = [];
      for (let i = 0; i <= 18; i++) {
        const p = spring(i / 18);
        const swing = Math.sin(Math.PI * Math.min(1, Math.max(0, p))) * bend;
        path.push({
          translate: `${(dx * (1 - p) - (dy / far) * swing).toFixed(1)}px ${(dy * (1 - p) + (dx / far) * swing).toFixed(1)}px`,
          rotate: `${(quirk(item.id) * 55 * wild * (1 - p)).toFixed(2)}deg`,
        });
      }
      tile.animate(path, {
        duration: 720,
        delay: Math.min(dealt++ * 16, 320),
        fill: "backwards",
      });
    }
  };
  for (const item of items) {
    if (place.top + y > tall * 1.3) return;
    if (item.day !== undefined) {
      flush(true);
      const title = document.createElement("h2");
      title.className =
        "absolute left-0 flex max-w-full items-end gap-3 whitespace-nowrap px-1.5 pb-2 text-sm font-semibold leading-tight text-ink";
      title.style.cssText = `top:${y}px;height:${header}px`;
      title.textContent = item.day;
      if (item.album) {
        const album = document.createElement("span");
        album.className = "min-w-0 truncate font-medium text-ink-2";
        album.textContent = item.album;
        title.appendChild(album);
      }
      box.appendChild(title);
      y += header;
    }
    group.push(item);
  }
  // With more photos to come, only the real wall knows how this day ends.
  flush(!more);
}

const MOST = 40;

export function earlyItems(
  items: MediaItem[],
  options: {
    grouped: boolean;
    showAlbum?: boolean;
    dateSource?: "taken" | "uploaded";
  },
): EarlyItem[] {
  let current = "";
  return items.slice(0, MOST).map((item) => {
    const early: EarlyItem = {
      id: item.id,
      ratio: aspectOf(item),
      src: item.thumbnailUrl ?? null,
      large: item.mimeType.startsWith("image/")
        ? (item.thumbnailLargeUrl ?? null)
        : null,
      color: item.color ?? null,
    };
    if (!options.grouped) return early;
    const key = clusterKey(item, options);
    if (key !== current) {
      current = key;
      early.day = dayLabel(mediaDate(item, options.dateSource));
      if (options.showAlbum) early.album = item.event?.name;
    }
    return early;
  });
}

export function earlyScript(items: EarlyItem[], gap: number) {
  const setup: Setup = {
    items,
    more: items.length === MOST,
    gap,
    header: HEADER_HEIGHT,
    sizes: PHOTO_SIZES,
  };
  const data = JSON.stringify(setup).replace(/</g, "\\u003c");
  return `<script>(function(){var placeEarly=${placeEarly};placeEarly(document.currentScript.parentNode,${data},{arrange:${arrange},target:${targetRowHeight},spring:${spring},quirk:${quirk}})})()</script>`;
}
