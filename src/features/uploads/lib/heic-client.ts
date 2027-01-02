const CONVERSION_TIMEOUT_MS = 90_000;

type DecodedHeic = { blob: Blob; width: number; height: number };
export type HeicWorkerResponse =
  { image: DecodedHeic } | { error: string; invalidInput?: boolean };

export class HeicInputError extends Error {}

/** A fresh, disposable decoder with bounded execution and immediate cancellation. */
export function decodeHeic(
  original: File,
  signal?: AbortSignal,
): Promise<DecodedHeic> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error("Upload cancelled"));
    let worker: Worker | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let settled = false;
    const finish = (result: Error | DecodedHeic) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      worker?.terminate();
      if (result instanceof Error) reject(result);
      else resolve(result);
    };
    const cancel = () => finish(new Error("Upload cancelled"));
    signal?.addEventListener("abort", cancel, { once: true });
    timer = setTimeout(
      () =>
        finish(new Error("HEIC conversion timed out. Try this photo again.")),
      CONVERSION_TIMEOUT_MS,
    );
    try {
      worker = new Worker(new URL("./heic.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.onmessage = ({ data }: MessageEvent<HeicWorkerResponse>) => {
        if ("image" in data) finish(data.image);
        else if (data.invalidInput) finish(new HeicInputError(data.error));
        else finish(new Error(data.error));
      };
      worker.onerror = (event) => {
        event.preventDefault();
        finish(new Error(event.message || "HEIC decoder could not start"));
      };
      worker.onmessageerror = () =>
        finish(new Error("HEIC decoder response failed"));
      worker.postMessage({ file: original });
    } catch (error) {
      finish(error instanceof Error ? error : new Error(String(error)));
    }
  });
}
