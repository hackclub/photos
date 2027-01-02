import type { BlurRect } from "@/features/blur/drafts";
import { clamp } from "@/lib/clamp";

const NORMAL = 8;
const LEAST = 4;
const MOST = 16;

/**
 * How strong a blur has to be. Spots are boiled down to blocks of 64 pixels
 * first, and a big face in a sharp photo is still a face after that.
 */
export function suggestIntensity(
  spots: readonly BlurRect[],
  photo: { width: number; height: number },
) {
  const sizes = spots.map((spot) => ({
    side: Math.max(spot.width * photo.width, spot.height * photo.height),
    area: spot.width * spot.height,
  }));
  const biggest = sizes.sort((a, b) => b.side - a.side)[0];
  if (!biggest?.side) return NORMAL;
  const bySide = Math.log2(biggest.side / 160) * 2.5;
  const byArea = biggest.area > 0.12 ? 1 : biggest.area > 0.05 ? 0.5 : 0;
  const bySharpness = Math.max(
    0,
    Math.log2(Math.max(photo.width, photo.height) / 1800),
  );
  return clamp(Math.round(7 + bySide + byArea + bySharpness), LEAST, MOST);
}
