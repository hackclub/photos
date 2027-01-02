import {
  abortParts,
  completeParts,
  signParts,
  startUpload,
} from "@/features/uploads/actions";

const MB = 1024 * 1024;
const PARTS_FROM = 100 * MB;
/** Signed links are asked for in helpings this big. */
const SIGN_AT_ONCE = 100;
const ATTEMPTS = 4;
const STALLED_MS = 60_000;

/** `retry`: trying the same thing again could work. */
export class UploadError extends Error {
  constructor(
    message: string,
    readonly retry = false,
    readonly status?: number,
  ) {
    super(message);
  }
}

/** Actions say "Failed to …" when it broke, and what's wrong when it's you. */
export function unwrap<T extends { success: boolean; error?: string }>(
  result: T,
) {
  if (result.success) return result as Extract<T, { success: true }>;
  const message = result.error ?? "Failed to upload";
  throw new UploadError(message, message.startsWith("Failed to"));
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal.addEventListener("abort", stop, { once: true });
  });

const backOnline = (signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (navigator.onLine) return resolve();
    window.addEventListener("online", () => resolve(), { once: true, signal });
    signal.addEventListener("abort", () => reject(signal.reason), {
      once: true,
    });
  });

/** Tries again after a bit, longer each time. Being offline doesn't count. */
export async function retry<T>(
  signal: AbortSignal,
  work: () => Promise<T>,
  worthIt = (error: unknown) => !(error instanceof UploadError) || error.retry,
): Promise<T> {
  for (let attempt = 1; ; ) {
    await backOnline(signal);
    signal.throwIfAborted();
    try {
      return await work();
    } catch (error) {
      signal.throwIfAborted();
      if (!worthIt(error)) throw error;
      if (navigator.onLine && attempt++ >= ATTEMPTS) throw error;
      await sleep(
        Math.min(8000, 250 * 2 ** attempt) + Math.random() * 400,
        signal,
      );
    }
  }
}

/** XHR, because fetch can't say how far an upload is. Returns the ETag. */
function put(
  url: string,
  body: Blob,
  type: string,
  signal: AbortSignal,
  onProgress: (bytes: number) => void,
) {
  return new Promise<string>((resolve, reject) => {
    const request = new XMLHttpRequest();
    const stop = () => request.abort();
    let stalled: ReturnType<typeof setTimeout>;
    const alive = () => {
      clearTimeout(stalled);
      stalled = setTimeout(stop, STALLED_MS);
    };
    request.open("PUT", url);
    request.setRequestHeader("Content-Type", type);
    request.upload.onprogress = (event) => {
      alive();
      onProgress(event.loaded);
    };
    request.onloadend = () => {
      clearTimeout(stalled);
      signal.removeEventListener("abort", stop);
      const { status } = request;
      if (signal.aborted) reject(signal.reason);
      else if (status >= 200 && status < 300) {
        resolve(request.getResponseHeader("ETag")?.replaceAll('"', "") ?? "");
      } else {
        const passing =
          status === 0 || status === 408 || status === 429 || status >= 500;
        reject(new UploadError(`Upload failed (${status})`, passing, status));
      }
    };
    signal.addEventListener("abort", stop, { once: true });
    alive();
    request.send(body);
  });
}

export const putFile = (
  url: string,
  body: Blob,
  type: string,
  signal: AbortSignal,
  onProgress: (bytes: number) => void = () => {},
) => retry(signal, () => put(url, body, type, signal, onProgress));

/** Small devices can't hold as much at once. */
export const isSmallDevice = () => {
  const { deviceMemory } = navigator as { deviceMemory?: number };
  return (deviceMemory ?? 8) <= 3 || (navigator.hardwareConcurrency || 4) <= 4;
};

async function putInParts(
  file: File,
  upload: { key: string; uploadId: string },
  signal: AbortSignal,
  onProgress: (bytes: number) => void,
) {
  const small = isSmallDevice();
  const size = (small ? 16 : file.size > 1024 * MB ? 64 : 32) * MB;
  const total = Math.ceil(file.size / size);
  const numbers = Array.from({ length: total }, (_, index) => index + 1);
  const urls: string[] = [];
  for (let at = 0; at < total; at += SIGN_AT_ONCE) {
    const batch = numbers.slice(at, at + SIGN_AT_ONCE);
    urls.push(...unwrap(await signParts(upload, batch)).urls);
  }
  const sent = new Map<number, number>();
  const parts: { ETag: string; PartNumber: number }[] = [];
  const waiting = [...numbers];
  const carry = async () => {
    for (let n = waiting.shift(); n; n = waiting.shift()) {
      const number = n;
      const part = file.slice((number - 1) * size, number * size);
      const tag = await putFile(
        urls[number - 1],
        part,
        file.type,
        signal,
        (bytes) => {
          sent.set(number, bytes);
          onProgress([...sent.values()].reduce((sum, one) => sum + one, 0));
        },
      );
      parts.push({ ETag: tag, PartNumber: number });
    }
  };
  await Promise.all(Array.from({ length: small ? 3 : 12 }, carry));
  parts.sort((a, b) => a.PartNumber - b.PartNumber);
  await retry(signal, async () => unwrap(await completeParts(upload, parts)));
}

/** Straight from the browser to storage. */
export async function sendFile(
  eventId: string,
  file: File,
  poster: Blob | null,
  signal: AbortSignal,
  onProgress: (fraction: number) => void,
) {
  const inParts = file.size > PARTS_FROM;
  const progress = (bytes: number) => onProgress(bytes / file.size);
  const attempt = async () => {
    const target = await retry(signal, async () =>
      unwrap(
        await startUpload(
          eventId,
          { name: file.name, type: file.type, size: file.size },
          inParts,
        ),
      ),
    );
    const { key, mediaId, posterUrl, url, uploadId } = target;
    if (url) await putFile(url, file, file.type, signal, progress);
    else if (uploadId) {
      const upload = { key, uploadId };
      await putInParts(file, upload, signal, progress).catch((error) => {
        void abortParts(upload).catch(() => {});
        throw error;
      });
    }
    if (poster) {
      // A video without its still is better than no video.
      await putFile(posterUrl, poster, "image/jpeg", signal).catch(() => {});
      signal.throwIfAborted();
    }
    return { key, mediaId };
  };
  // 403 means the link ran out, so get a new one.
  return retry(
    signal,
    attempt,
    (error) => error instanceof UploadError && error.status === 403,
  );
}
