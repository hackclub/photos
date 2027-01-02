"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { PhotoComment, PhotoInfo } from "@/features/lightbox/queries";
import { query } from "@/lib/query";

export type { PhotoInfo };
export type Comment = Omit<PhotoComment, "replies"> & {
  replies: Comment[];
  /** Stays the same when the server gives it its real id. */
  key?: string;
  /** On its way to the server. */
  sending?: boolean;
};
export type Info = Omit<PhotoInfo, "comments"> & { comments: Comment[] };

const FRESH_MS = 30_000;
const KEEP = 80;
const known = new Map<string, { info: Info; at: number }>();
const asking = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();

function remember(id: string, info: Info, at = Date.now()) {
  known.delete(id);
  known.set(id, { info, at });
  const [oldest] = known.keys();
  if (known.size > KEEP) known.delete(oldest);
  for (const tell of listeners) tell();
}

/** Gets it ready, unless we just had it. */
export function loadPhotoInfo(id: string, again = false) {
  const have = known.get(id);
  if (!again && have && Date.now() - have.at < FRESH_MS) return;
  if (asking.has(id)) return;
  const work = query("photoInfo", id)
    .then((info) => remember(id, info))
    .catch(() => {})
    .finally(() => asking.delete(id));
  asking.set(id, work);
}

/** Show a change right away. */
export function changePhotoInfo(id: string, change: (info: Info) => Info) {
  const have = known.get(id);
  if (have) remember(id, change(have.info), have.at);
}

const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => void listeners.delete(tell);
};

export function usePhotoInfo(id: string) {
  const info = useSyncExternalStore(
    subscribe,
    () => known.get(id)?.info ?? null,
    () => null,
  );
  useEffect(() => {
    // Racing past photos shouldn't ask about every one of them.
    const timer = setTimeout(() => loadPhotoInfo(id), known.has(id) ? 0 : 90);
    return () => clearTimeout(timer);
  }, [id]);
  return info;
}
