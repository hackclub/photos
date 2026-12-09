const CONVERSION_TIMEOUT_MS = 90_000;

/** A fresh, disposable decoder with bounded execution and immediate cancellation. */
export function decodeHeic(
  original: File,
  signal?: AbortSignal,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error("Upload cancelled"));
    let worker: Worker | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let settled = false;
    const finish = (error?: Error, blob?: Blob) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      worker?.terminate();
      if (error) reject(error);
      else if (blob) resolve(blob);
      else reject(new Error("HEIC decoder returned no image"));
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
      worker.onmessage = (
        event: MessageEvent<{ blob?: Blob; error?: string }>,
      ) =>
        event.data.error
          ? finish(new Error(event.data.error))
          : finish(undefined, event.data.blob);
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
