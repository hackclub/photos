import type { CSSProperties } from "react";
import type { BlurRect } from "@/features/blur/drafts";
import { clamp as within } from "@/lib/clamp";
import type { MediaItem } from "@/lib/media-types";

export type Point = { x: number; y: number };
export type Zoom = { s: number; x: number; y: number };
export const WHOLE: Zoom = { s: 1, x: 0, y: 0 };
export const FLY = "cubic-bezier(0.22, 1.12, 0.36, 1)";
export const CORNERS = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
] as const;
/** How many photos the strip has on it at once. */
export const STRIP = 40;

export const clamp = (value: number, low = 0, high = 1) =>
  within(value, low, high);
export const shape = (item: MediaItem) =>
  item.width && item.height ? item.width / item.height : 1.5;

/** The spot between two points. */
export const between = (a: Point, b: Point): BlurRect => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  width: Math.abs(a.x - b.x),
  height: Math.abs(a.y - b.y),
});

/** A window onto the soft copy of the photo, lined up with the photo. */
export const windowOnto = (r: BlurRect): CSSProperties => ({
  left: `${r.x * 100}%`,
  top: `${r.y * 100}%`,
  width: `${r.width * 100}%`,
  height: `${r.height * 100}%`,
  backgroundSize: `${100 / r.width}% ${100 / r.height}%`,
  backgroundPosition: `${r.width < 1 ? (r.x / (1 - r.width)) * 100 : 0}% ${
    r.height < 1 ? (r.y / (1 - r.height)) * 100 : 0
  }%`,
});

/**
 * The whole photo as soft as the real blur makes it. The server boils a spot
 * down to blocks of 64 pixels and smooths them, so a tiny copy stretched back
 * out looks the same, and costs nothing to move around.
 */
export async function soften(item: MediaItem) {
  if (!item.thumbnailUrl) return null;
  const url = new URL(item.thumbnailUrl, location.href);
  if (url.origin === location.origin) url.searchParams.set("direct", "1");
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = url.href;
  await img.decode();
  const across = Math.round(
    clamp((item.width ?? img.naturalWidth) / 110, 5, 60),
  );
  const down = Math.max(3, Math.round(across / shape(item)));
  const draw = (from: CanvasImageSource, w: number, h: number) => {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(from, 0, 0, w, h);
    }
    return canvas;
  };
  return draw(draw(img, across, down), across * 6, down * 6).toDataURL(
    "image/png",
  );
}
