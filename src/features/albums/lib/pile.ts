import type { AlbumPreview } from "@/features/albums/queries";

export const HAND = 5;

function sizeOf({ ratio }: AlbumPreview) {
  // Banners aren't photos, so they fill it.
  const shape = Math.min(2.4, Math.max(0.42, ratio ?? 4 / 3)) / (4 / 3);
  return { w: Math.min(1, shape), h: Math.min(1, 1 / shape) };
}
export function cut(card: AlbumPreview) {
  const { w, h } = sizeOf(card);
  return {
    left: `${50 - w * 50}%`,
    top: `${100 - h * 100}%`,
    width: `${w * 100}%`,
    height: `${h * 100}%`,
  };
}
export function place(
  card: AlbumPreview,
  x: number,
  y: number,
  turn: number,
  size: number,
) {
  const { w, h } = sizeOf(card);
  return `translate(${x / w}%, ${y / h}%) rotate(${turn}deg) scale(${size})`;
}

export function behindBanner(
  card: AlbumPreview,
  index: number,
  front: number,
  count: number,
) {
  if (index === 0) return { top: "50%", height: "50%", zIndex: HAND * 3 };
  const slot = index - 1 - (count - 2) / 2;
  const at = Math.min(count - 2, Math.floor((front / count) * (count - 1)));
  const up = index - 1 === at;
  return {
    transform: place(
      card,
      slot * 21,
      up ? -30 : slot * slot * 1.5 - 19,
      slot * (up ? 2 : 7),
      up ? 0.78 : 0.62,
    ),
    zIndex: HAND * 2 - Math.abs(index - 1 - at),
  };
}

export function fanned(
  card: AlbumPreview,
  index: number,
  front: number,
  count: number,
) {
  const slot = index - (count - 1) / 2;
  const up = index === front;
  return {
    transform: place(
      card,
      slot * 19,
      up ? -13 : slot * slot * 1.6 - 4,
      slot * (up ? 2 : 6.5),
      up ? 0.94 : 0.78,
    ),
    zIndex: HAND * 2 - Math.abs(index - front),
  };
}
