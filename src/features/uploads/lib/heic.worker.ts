import createLibheif from "libheif-js/libheif-wasm/libheif-bundle.mjs";
import { MAX_IMAGE_BYTES, MAX_IMAGE_PIXELS } from "@/lib/media-files";
import { BrokenImageError } from "./broken-image";
// Only the types: a worker that loads what starts it never finishes building.
import type { Decoded, HeicResponse } from "./heic";

async function decode(file: File): Promise<Decoded> {
  const { HeifDecoder } = await createLibheif();
  const images = new HeifDecoder().decode(
    new Uint8Array(await file.arrayBuffer()),
  );
  const image = images.find((entry) => entry.is_primary()) ?? images[0];
  if (!image) {
    throw new BrokenImageError("This HEIC is damaged. Export it as a JPEG.");
  }
  const width = image.get_width();
  const height = image.get_height();
  if (width < 1 || height < 1 || width * height > MAX_IMAGE_PIXELS) {
    throw new BrokenImageError("This HEIC has too many pixels.");
  }
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No canvas");
  const pixels = await new Promise<ImageData | null>((resolve) =>
    image.display(context.createImageData(width, height), resolve),
  );
  if (!pixels) {
    throw new BrokenImageError("This HEIC is damaged. Export it as a JPEG.");
  }
  context.putImageData(pixels, 0, 0);
  const blob = await canvas.convertToBlob({
    type: "image/jpeg",
    quality: 0.92,
  });
  if (blob.size > MAX_IMAGE_BYTES) {
    throw new BrokenImageError("This HEIC is over 50 MB as a JPEG.");
  }
  return { blob, width, height };
}

self.onmessage = async ({ data }: MessageEvent<File>) => {
  const answer: HeicResponse = await decode(data).then(
    (image) => ({ image }),
    (error) => ({
      error: error instanceof Error ? error.message : String(error),
      broken: error instanceof BrokenImageError,
    }),
  );
  self.postMessage(answer);
};
