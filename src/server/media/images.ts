import sharp, { type SharpInput, type SharpOptions } from "sharp";
import { createLimiter } from "@/lib/concurrency";
import { MAX_IMAGE_PIXELS } from "@/lib/media-files";
import { numberEnv } from "@/server/env";

export const MAX_BUFFERED_BYTES = 64 * 1024 * 1024;
const seconds = numberEnv("SHARP_TIMEOUT_SECONDS", {
  fallback: 30,
  min: 5,
  max: 120,
});

sharp.cache({ memory: 32, files: 0, items: 64 });
sharp.concurrency(2);

export const withImageSlot = createLimiter("image-processing", 2, 8);
/** Never "busy": someone dropping 300 photos waits instead of losing the last ones. */
export const withFinalizeSlot = createLimiter("finalize", 4);
export const withVideoSlot = createLimiter("video-metadata", 1);

export const openImage = (input: SharpInput, options: SharpOptions = {}) =>
  sharp(input, { limitInputPixels: MAX_IMAGE_PIXELS, ...options }).timeout({
    seconds,
  });

export const renderBanner = (input: Buffer) =>
  withImageSlot(() =>
    openImage(input)
      .rotate()
      .resize(2000, null, { withoutEnlargement: true })
      .jpeg({ quality: 80, mozjpeg: true })
      .toBuffer(),
  );
