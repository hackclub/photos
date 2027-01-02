import { clamp } from "@/lib/clamp";
import { readImage } from "./derivatives";
import { openImage, withImageSlot } from "./images";

/** All four are fractions of the photo. */
export type BlurRegion = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type BlurredImage = { buffer: Buffer; mimeType: string };

export const blurredExtension = (mimeType: string) =>
  ({ "image/png": "png", "image/webp": "webp" })[mimeType] ?? "jpg";

export const renderBlurThumbnail = (buffer: Buffer) =>
  withImageSlot(() =>
    openImage(buffer)
      .resize(400, 400, { fit: "cover", position: "center" })
      .jpeg({ quality: 80, mozjpeg: true })
      .toBuffer(),
  );

/** Bigger faces in bigger photos need more, or you can still tell who it is. */
function recommendedIntensity(
  regions: BlurRegion[],
  width: number,
  height: number,
) {
  const largest = regions
    .map((region) => ({
      side: Math.max(region.width * width, region.height * height),
      area: region.width * region.height,
    }))
    .sort((a, b) => b.side - a.side)[0];
  if (!largest?.side) return 8;
  const bySide = Math.log2(largest.side / 160) * 2.5;
  const byArea = largest.area > 0.12 ? 1 : largest.area > 0.05 ? 0.5 : 0;
  const byPhoto = Math.max(0, Math.log2(Math.max(width, height) / 1800));
  return clamp(Math.round(7 + bySide + byArea + byPhoto), 4, 16);
}

/** Pixelates and then blurs each region, so it can't be sharpened back. */
export function renderBlurredPhoto(
  sourceKey: string,
  regions: BlurRegion[],
  mimeType: string,
  intensity?: number,
): Promise<BlurredImage> {
  return withImageSlot(async () => {
    const { data: base, info } = await openImage(await readImage(sourceKey))
      .rotate()
      .keepIccProfile()
      .toBuffer({ resolveWithObject: true });
    const { width, height } = info;
    const sigma = Math.max(
      40,
      (intensity ?? recommendedIntensity(regions, width, height)) * 6,
    );

    const overlays = [];
    for (const region of regions) {
      const [x1, x2] = [region.x, region.x + region.width].sort(
        (a, b) => a - b,
      );
      const [y1, y2] = [region.y, region.y + region.height].sort(
        (a, b) => a - b,
      );
      const left = clamp(Math.floor(x1 * width), 0, width - 1);
      const top = clamp(Math.floor(y1 * height), 0, height - 1);
      const box = {
        width: clamp(Math.ceil(x2 * width), 0, width) - left,
        height: clamp(Math.ceil(y2 * height), 0, height) - top,
      };
      if (box.width <= 0 || box.height <= 0) continue;
      const pixels = await openImage(base)
        .extract({ left, top, ...box })
        .resize(
          Math.max(1, Math.floor(box.width / 64)),
          Math.max(1, Math.floor(box.height / 64)),
          { kernel: "nearest" },
        )
        .toBuffer();
      const input = await openImage(pixels)
        .resize(box.width, box.height, { kernel: "nearest", fit: "fill" })
        .blur(sigma)
        .toBuffer();
      overlays.push({ input, left, top });
    }

    const output = openImage(base).composite(overlays).keepIccProfile();
    if (mimeType === "image/png") {
      return { buffer: await output.png().toBuffer(), mimeType };
    }
    if (mimeType === "image/webp") {
      return {
        buffer: await output.webp({ quality: 90 }).toBuffer(),
        mimeType,
      };
    }
    return {
      buffer: await output.jpeg({ quality: 95, mozjpeg: true }).toBuffer(),
      mimeType: "image/jpeg",
    };
  });
}
