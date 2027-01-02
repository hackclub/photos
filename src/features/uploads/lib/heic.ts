const TIMEOUT_MS = 90_000;

export type Decoded = { blob: Blob; width: number; height: number };
export type HeicResponse =
  { image: Decoded } | { error: string; broken: boolean };

/** The photo itself is the problem, so trying again won't help. */
export class BrokenImageError extends Error {}

/** Most browsers can't show HEIC. A worker turns it into a JPEG, then goes. */
export async function decodeHeic(file: File, signal: AbortSignal) {
  const worker = new Worker(new URL("./heic.worker.ts", import.meta.url), {
    type: "module",
  });
  const limit = AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]);
  try {
    return await new Promise<Decoded>((resolve, reject) => {
      limit.addEventListener("abort", () => reject(limit.reason), {
        once: true,
      });
      limit.throwIfAborted();
      worker.onerror = (event) => reject(new Error(event.message));
      worker.onmessage = ({ data }: MessageEvent<HeicResponse>) => {
        if ("image" in data) resolve(data.image);
        else reject(new (data.broken ? BrokenImageError : Error)(data.error));
      };
      worker.postMessage(file);
    });
  } finally {
    worker.terminate();
  }
}
