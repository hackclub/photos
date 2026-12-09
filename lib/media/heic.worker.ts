// One worker per conversion. Terminating it also disposes the decoder's nested
// worker, so a failed decode cannot poison retries or retain image memory.
import { heicTo } from "heic-to/next";

self.onmessage = async (event: MessageEvent<{ file: File }>) => {
  try {
    // Use the same bundled decoder in every browser, without relying on HEIC
    // support from the browser or operating system.
    const blob = await heicTo({
      blob: event.data.file,
      type: "image/jpeg",
      quality: 0.92,
    });
    if (!blob.size || blob.type !== "image/jpeg") {
      throw new Error("Decoder did not produce a JPEG");
    }
    self.postMessage({ blob });
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
