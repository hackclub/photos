"use client";

import { track } from "@vercel/analytics";
import { useSyncExternalStore } from "react";
import { findDuplicates } from "@/features/uploads/actions";
import { isHeic, mediaFileProblem } from "@/lib/media-files";
import type { MediaItem } from "@/lib/media-types";
import { plainError } from "@/lib/plain-error";
import { BrokenImageError } from "./broken-image";
import { createPace } from "./pace";
import { type Prepared, prepare, typed } from "./prepare";
import { isSmallDevice, retry, sendFile, UploadError } from "./transfer";

export type UploadStatus =
  | "waiting"
  | "sending"
  | "saving"
  | "done"
  | "duplicate"
  | "stopped"
  | "failed";

export type Upload = {
  id: string;
  /** As it was picked. */
  file: File;
  eventId: string;
  eventSlug?: string;
  status: UploadStatus;
  /** An object URL. Empty when there's nothing to show. */
  preview: string;
  converting?: boolean;
  error?: string;
  /** The file is the problem, so trying again won't help. */
  broken?: boolean;
  finishedAt?: number;
};

type State = {
  uploads: readonly Upload[];
  online: boolean;
  problem: string | null;
  /** Bytes per second. */
  speed: number;
  secondsLeft: number | null;
};

const EMPTY: State = {
  uploads: [],
  online: true,
  problem: null,
  speed: 0,
  secondsLeft: null,
};

/** Heard by every gallery that's open. */
export const PHOTOS_UPLOADED = "photos:uploaded";
/** Everything that was going up is done. */
export const UPLOADS_FINISHED = "photos:finished";

const TICK_MS = 500;
const CHECK_AT_ONCE = 2000;
const PACE_EVERY = 4;

let state = EMPTY;
const listeners = new Set<() => void>();
/** Not part of the state: this changes hundreds of times a second. */
const progress = new Map<string, number>();
const running = new Map<string, AbortController>();
/** Converted files, so that trying again doesn't start from zero. */
const prepared = new Map<string, Prepared>();
/** Being looked up: maybe they're in the album already. */
const held = new Set<string>();

let pace = createPace(40);
let clock: ReturnType<typeof setInterval> | undefined;
let sent = { bytes: 0, at: 0, ticks: 0 };

const update = (changes: Partial<State>) => {
  state = { ...state, ...changes };
  for (const tell of listeners) tell();
};
const patch = (id: string, changes: Partial<Upload>) =>
  update({
    uploads: state.uploads.map((upload) => {
      if (upload.id !== id) return upload;
      if (changes.preview && upload.preview) {
        URL.revokeObjectURL(upload.preview);
      }
      return { ...upload, ...changes };
    }),
  });

export const isBusy = ({ status }: Upload) =>
  status === "waiting" || status === "sending" || status === "saving";
/** From 0 to 1. */
export const progressOf = (id: string) => progress.get(id) ?? 0;

function forget(upload: Upload) {
  running.get(upload.id)?.abort();
  if (upload.preview) URL.revokeObjectURL(upload.preview);
  held.delete(upload.id);
  prepared.delete(upload.id);
  progress.delete(upload.id);
}

async function save(
  upload: Upload,
  { file, exif }: Prepared,
  stored: { key: string; mediaId: string },
  signal: AbortSignal,
) {
  // A route, because server actions wait for each other.
  const response = await fetch("/api/upload/finalize", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      ...stored,
      eventId: upload.eventId,
      filename: file.name,
      mimeType: file.type,
      exif,
    }),
    signal,
  });
  const body = await response.json().catch(() => null);
  if (response.ok) return body.item as MediaItem;
  throw new UploadError(
    body?.error ?? "Failed to save it",
    response.status === 429 || response.status >= 500,
    response.status,
  );
}

async function run(upload: Upload) {
  const { id, eventId } = upload;
  const stop = new AbortController();
  const { signal } = stop;
  running.set(id, stop);
  progress.set(id, 0);
  patch(id, { status: "sending", error: undefined });
  try {
    let ready = prepared.get(id);
    if (!ready) {
      ready = await prepare(upload.file, signal, () =>
        patch(id, { converting: true }),
      );
      signal.throwIfAborted();
      prepared.set(id, ready);
      const shown = ready.poster ?? (ready.file !== upload.file && ready.file);
      patch(id, {
        converting: false,
        ...(shown && { preview: URL.createObjectURL(shown) }),
      });
    }
    const { file, poster } = ready;
    const stored = await sendFile(eventId, file, poster, signal, (part) =>
      // The last bit is the server's: it still has to file the photo.
      progress.set(id, Math.min(0.9, part * 0.9)),
    );
    progress.set(id, 0.94);
    patch(id, { status: "saving" });
    const files = ready;
    const item = await retry(signal, () => save(upload, files, stored, signal));
    progress.set(id, 1);
    prepared.delete(id);
    patch(id, { status: "done", finishedAt: performance.now() });
    window.dispatchEvent(
      new CustomEvent(PHOTOS_UPLOADED, { detail: { eventId, item } }),
    );
  } catch (error) {
    if (signal.aborted) return;
    const broken = error instanceof BrokenImageError;
    if (broken) track("upload_image_broken");
    else if (navigator.onLine) pace.failed();
    patch(id, {
      status: "failed",
      converting: false,
      broken,
      error:
        broken || error instanceof UploadError
          ? plainError(error.message, "Didn't go through")
          : navigator.onLine
            ? "Didn't go through"
            : "No internet",
    });
  } finally {
    if (running.get(id) === stop) running.delete(id);
    next();
  }
}

/** Starts whatever may start. */
function next() {
  const busy = state.uploads.filter(isBusy);
  if (busy.length === 0) return finish();
  // What's running waits for the network by itself.
  if (!state.online) return;
  const free = pace.limit - running.size;
  const ready = busy.filter(
    ({ id, status }) => status === "waiting" && !held.has(id),
  );
  for (const upload of ready.slice(0, Math.max(0, free))) void run(upload);
}

function finish() {
  if (!clock) return;
  clearInterval(clock);
  clock = undefined;
  const count = (status: UploadStatus) =>
    state.uploads.filter((upload) => upload.status === status).length;
  track("upload_finished", {
    total_count: state.uploads.length,
    success_count: count("done"),
    error_count: count("failed"),
  });
  update({ speed: 0, secondsLeft: null });
  if (count("done") > 0) window.dispatchEvent(new Event(UPLOADS_FINISHED));
}

function start() {
  if (!clock) {
    pace = createPace(isSmallDevice() ? 3 : 40);
    sent = { bytes: measure().done, at: performance.now(), ticks: 0 };
    clock = setInterval(tick, TICK_MS);
  }
  next();
}

function measure() {
  let total = 0;
  let done = 0;
  for (const upload of state.uploads) {
    if (!isBusy(upload) && upload.status !== "done") continue;
    total += upload.file.size;
    done += upload.file.size * progressOf(upload.id);
  }
  return { total, done };
}

function tick() {
  const { total, done } = measure();
  const now = performance.now();
  const current = Math.max(0, done - sent.bytes) / ((now - sent.at) / 1000);
  // Smoothed, or the time left would jump around.
  const speed = state.speed ? state.speed * 0.9 + current * 0.1 : current;
  sent = { bytes: done, at: now, ticks: sent.ticks + 1 };
  if (sent.ticks % PACE_EVERY === 0) {
    pace.sample(speed, running.size);
    next();
  }
  update({
    speed,
    secondsLeft: speed > 1024 ? ((total - done) / speed) * 1.05 : null,
  });
}

/** Leaves out what's in the album already. If that fails, everything goes up. */
async function skipDuplicates(eventId: string, uploads: Upload[]) {
  // A converted HEIC has another name and size there.
  const known = uploads.filter(({ file }) => !isHeic(file));
  const repeated = new Set<string>();
  try {
    for (let at = 0; at < known.length; at += CHECK_AT_ONCE) {
      const batch = known.slice(at, at + CHECK_AT_ONCE);
      const files = batch.map(({ file }) => ({
        name: file.name,
        size: file.size,
      }));
      const { duplicates = [] } = await findDuplicates(eventId, files);
      for (const index of duplicates) repeated.add(batch[index].id);
    }
  } catch {}
  for (const { id } of uploads) held.delete(id);
  update({
    uploads: state.uploads.map((upload) =>
      repeated.has(upload.id) && upload.status === "waiting"
        ? { ...upload, status: "duplicate" }
        : upload,
    ),
  });
  next();
}

const PROBLEMS: Record<string, string> = {
  "Image too large (max 50MB)": "is over 50 MB",
  "Video too large (max 5GB)": "is over 5 GB",
};

function problemWith(file: File) {
  const type = isHeic(file) ? "image/jpeg" : file.type;
  const problem = mediaFileProblem({ type, size: file.size });
  return (
    problem && `${file.name} ${PROBLEMS[problem] ?? "isn't a photo or video"}`
  );
}

const keyOf = (eventId: string, file: File) =>
  [eventId, file.name, file.size, file.lastModified].join("|");

export function addFiles(picked: File[], eventId: string, eventSlug?: string) {
  const files = picked.map(typed);
  const problems = files.flatMap((file) => problemWith(file) ?? []);
  const good = files.filter((file) => !problemWith(file));
  track("upload_added", {
    event_id: eventId,
    file_count: good.length,
    rejected_count: problems.length,
    total_bytes: good.reduce((sum, file) => sum + file.size, 0),
  });
  if (problems.length > 0) {
    const shown = problems.slice(0, problems.length > 3 ? 2 : 3).join(". ");
    const more =
      problems.length > 3 ? ` Same goes for ${problems.length - 2} more.` : "";
    update({ problem: `${shown}.${more}` });
  }
  if (good.length === 0) return;

  const queued = new Set(
    state.uploads
      .filter((upload) => upload.status !== "stopped")
      .map((upload) => keyOf(upload.eventId, upload.file)),
  );
  const added = good.map((file): Upload => {
    const key = keyOf(eventId, file);
    const repeated = queued.has(key);
    queued.add(key);
    const visible = file.type.startsWith("image/") && !isHeic(file);
    return {
      id: crypto.randomUUID(),
      file,
      eventId,
      eventSlug,
      status: repeated ? "duplicate" : "waiting",
      preview: visible ? URL.createObjectURL(file) : "",
    };
  });
  const fresh = added.filter((upload) => upload.status === "waiting");
  for (const { id } of fresh) held.add(id);
  update({ uploads: [...state.uploads, ...added] });
  start();
  void skipDuplicates(eventId, fresh);
}

const stopWhere = (match: (upload: Upload) => boolean) => {
  const stopped = state.uploads.filter((one) => isBusy(one) && match(one));
  for (const { id } of stopped) {
    running.get(id)?.abort();
    held.delete(id);
  }
  update({
    uploads: state.uploads.map((upload) =>
      stopped.includes(upload) ? { ...upload, status: "stopped" } : upload,
    ),
  });
  next();
};
export const stopUpload = (id: string) => stopWhere((one) => one.id === id);
export const stopAll = () => stopWhere(() => true);

const retryWhere = (match: (upload: Upload) => boolean) => {
  update({
    uploads: state.uploads.map((upload) => {
      if (upload.broken || !match(upload)) return upload;
      progress.delete(upload.id);
      return { ...upload, status: "waiting", error: undefined };
    }),
  });
  start();
};
export const retryUpload = (id: string) =>
  retryWhere((one) => one.id === id && !isBusy(one));
export const retryAll = () => retryWhere((one) => one.status === "failed");

const removeWhere = (match: (upload: Upload) => boolean) => {
  const gone = state.uploads.filter(match);
  update({ uploads: state.uploads.filter((one) => !gone.includes(one)) });
  for (const upload of gone) forget(upload);
};
export const hideUpload = (id: string) => removeWhere((one) => one.id === id);
export const clearFinished = () => removeWhere((one) => !isBusy(one));
export const clearProblem = () => update({ problem: null });

function network() {
  update({ online: navigator.onLine });
  next();
}
/** "Leave site?", because that would stop them. */
function guard(event: BeforeUnloadEvent) {
  if (state.uploads.some(isBusy)) event.preventDefault();
}

function subscribe(tell: () => void) {
  if (listeners.size === 0) {
    window.addEventListener("online", network);
    window.addEventListener("offline", network);
    window.addEventListener("beforeunload", guard);
  }
  listeners.add(tell);
  return () => {
    listeners.delete(tell);
    if (listeners.size > 0) return;
    window.removeEventListener("online", network);
    window.removeEventListener("offline", network);
    window.removeEventListener("beforeunload", guard);
  };
}

export const useUploads = () =>
  useSyncExternalStore(
    subscribe,
    () => state,
    () => EMPTY,
  );
