"use client";

import { useSyncExternalStore } from "react";

/** How big photos are on the wall. One setting for every gallery. */
export const PHOTO_SIZES = [0.5, 0.7, 1, 1.45, 2.1];
const NORMAL = 2;
const KEY = "photo-size";

let current: number | null = null;
const listeners = new Set<() => void>();

function read() {
  if (current === null) {
    const saved = Number(localStorage.getItem(KEY) ?? NORMAL);
    current = PHOTO_SIZES[saved] ? saved : NORMAL;
  }
  return current;
}

export function setPhotoSize(index: number) {
  current = Math.min(PHOTO_SIZES.length - 1, Math.max(0, index));
  try {
    localStorage.setItem(KEY, String(current));
  } catch {}
  for (const listener of listeners) listener();
}

export function usePhotoSize() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    read,
    () => NORMAL,
  );
}
