import { aspectOf } from "@/features/gallery/lib/layout";
import type { MediaItem } from "@/lib/media-types";

export const TOP = 56;
export const BOTTOM = 8;
export const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

export type Rect = { x: number; y: number; w: number; h: number };

/** As big as it goes inside a box, in the middle. */
export function fitInto(item: MediaItem, box: Rect): Rect {
  const aspect =
    item.width && item.height ? item.width / item.height : aspectOf(item);
  const w = Math.min(box.w, box.h * aspect);
  const h = w / aspect;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

/**
 * The transform that puts a photo that's at `from` where `to` is. The stage
 * turns and scales around its own middle, not the photo's.
 */
export function moveOnto(
  from: Rect,
  to: Rect,
  stage: { w: number; h: number },
) {
  const scale = Math.max(to.w / from.w, to.h / from.h);
  const fromX = from.x + from.w / 2;
  const fromY = from.y + from.h / 2;
  const x = to.x + to.w / 2 - fromX + (fromX - stage.w / 2) * (1 - scale);
  const y = to.y + to.h / 2 - fromY + (fromY - stage.h / 2) * (1 - scale);
  return `translate(${x}px, ${y}px) scale(${scale})`;
}

export const rectOf = ({ x, y, width, height }: DOMRect): Rect => ({
  x,
  y,
  w: width,
  h: height,
});

/** The further you carry a photo, the more it shrinks into your hand. */
export const inHand = (x: number, y: number) =>
  y ? Math.max(0.45, 1 - Math.hypot(x, y) / 520) : 1;

/**
 * Photos are a stack of prints. `d` is how far one is from being on top: the
 * ones you've seen (below 0) are tossed off to the left, the next one waits
 * underneath and grows as it's uncovered.
 */
export function inStack(d: number, width: number) {
  if (d <= 0) {
    return { x: d * width * 1.12, y: d * d * 90, turn: d * 13, size: 1, on: 1 };
  }
  return {
    x: d * width * 0.16,
    y: d * 26,
    turn: d * 4,
    size: 1 - Math.min(d, 1) * 0.2,
    on: Math.max(0, 1 - d),
  };
}

/** One step closer to where it's going, however long the frame took. */
export function approach(position: number, target: number, elapsed: number) {
  const next = target + (position - target) * Math.exp(-elapsed / 78);
  return Math.abs(next - target) < 0.001 ? target : next;
}

/** Only what you can see while it moves, and what's next to where it ends. */
export function slidesAround(position: number, target: number, count: number) {
  const low = Math.floor(position);
  const high = Math.ceil(position);
  const near = [low - 1, low, high, high + 1, target - 1, target, target + 1];
  return [...new Set(near)].filter((index) => index >= 0 && index < count);
}
