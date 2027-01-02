import createLibheif from "libheif-js/libheif-wasm/libheif-bundle.mjs";
import { MAX_IMAGE_PIXELS, MAX_IMAGE_SIZE } from "@/server/media/validation";
import type { HeicWorkerResponse } from "./heic-client";

function respond(result: HeicWorkerResponse) {
  self.postMessage(result);
}

self.onmessage = async ({ data }: MessageEvent<{ file: File }>) => {
  try {
    const { HeifDecoder } = await createLibheif();
    const images = new HeifDecoder().decode(
      new Uint8Array(await data.file.arrayBuffer()),
    );
    const image = images.find((entry) => entry.is_primary()) ?? images[0];
    if (!image) {
      respond({
        error:
          "This HEIC photo is damaged or uses an unsupported format. Try exporting it as JPEG.",
        invalidInput: true,
      });
      return;
    }

    const width = image.get_width();
    const height = image.get_height();
    if (width < 1 || height < 1 || width * height > MAX_IMAGE_PIXELS) {
      respond({
        error: "This HEIC photo exceeds the supported image dimensions.",
        invalidInput: true,
      });
      return;
    }

    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not start JPEG encoding");
    const pixels = await new Promise<ImageData | null>((resolve) => {
      image.display(context.createImageData(width, height), resolve);
    });
    if (!pixels) {
      respond({
        error: "This HEIC photo couldn’t be decoded. Try exporting it as JPEG.",
        invalidInput: true,
      });
      return;
    }
    context.putImageData(pixels, 0, 0);
    const blob = await canvas.convertToBlob({
      type: "image/jpeg",
      quality: 0.92,
    });
    if (!blob.size || blob.type !== "image/jpeg")
      throw new Error("Could not encode JPEG");
    if (blob.size > MAX_IMAGE_SIZE) {
      respond({
        error:
          "This HEIC photo is over 50 MB after conversion. Try exporting a smaller JPEG.",
        invalidInput: true,
      });
      return;
    }
    respond({ image: { blob, width, height } });
  } catch (error) {
    respond({ error: error instanceof Error ? error.message : String(error) });
  }
};
