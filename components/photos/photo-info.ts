"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { PublicUser } from "@/lib/user-display";

export type PhotoComment = {
  id: string;
  content: string;
  createdAt: string;
  user: PublicUser;
  likeCount: number;
  hasLiked: boolean;
  replies: PhotoComment[];
  /** Stays the same when the server gives it its real id. */
  key?: string;
  /** On its way to the server. */
  sending?: boolean;
};

export type PhotoInfo = {
  liked: boolean;
  likeCount: number;
  camera: string | null;
  lens: string | null;
  /** Aperture and friends, when the camera wrote them down. */
  settings: { label: string; value: string }[];
  lat: number | null;
  lng: number | null;
  people: PublicUser[];
  /** Faces we think we know. */
  suggestions: { id: string; user: PublicUser; canConfirm: boolean }[];
  /** People in the same album. */
  around: PublicUser[];
  comments: PhotoComment[];
};

const FRESH = 30_000;
const KEEP = 80;
const known = new Map<string, { info: PhotoInfo; at: number }>();
const asking = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
const tell = () => {
  for (const listener of listeners) listener();
};

/** Gets it ready, unless we just had it. */
export function loadPhotoInfo(id: string, again = false) {
  const have = known.get(id);
  if (!again && have && Date.now() - have.at < FRESH) return Promise.resolve();
  const running = asking.get(id);
  if (running) return running;
  const work = fetch(`/api/photo/${id}`)
    .then(async (response) => {
      if (!response.ok) return;
      known.delete(id);
      known.set(id, { info: await response.json(), at: Date.now() });
      if (known.size > KEEP) known.delete(known.keys().next().value as string);
      tell();
    })
    .catch(() => {})
    .finally(() => asking.delete(id));
  asking.set(id, work);
  return work;
}

/** Show a change right away. */
export function changePhotoInfo(
  id: string,
  change: (info: PhotoInfo) => PhotoInfo,
) {
  const have = known.get(id);
  if (!have) return;
  known.set(id, { ...have, info: change(have.info) });
  tell();
}

export function usePhotoInfo(id: string) {
  const info = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => known.get(id)?.info ?? null,
    () => null,
  );
  useEffect(() => {
    // Racing past photos shouldn't ask about every one of them.
    const timer = setTimeout(
      () => void loadPhotoInfo(id),
      known.has(id) ? 0 : 90,
    );
    return () => clearTimeout(timer);
  }, [id]);
  return info;
}
