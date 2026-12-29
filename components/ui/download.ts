"use client";

import { useSyncExternalStore } from "react";
import { notify } from "@/components/ui/notify";
import { plainError } from "@/lib/plain-error";

/** The browser takes it from here, so you can go on. */
export function saveFile(url: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = "";
  document.body.append(link);
  link.click();
  link.remove();
}

/** Albums that are being packed, and how far. They go on when you leave a page. */
const packing = new Map<string, number>();
const listeners = new Set<() => void>();
function set(id: string, progress: number | null) {
  if (progress === null) packing.delete(id);
  else packing.set(id, progress);
  for (const listener of listeners) listener();
}

export function usePacking(id: string) {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => packing.get(id) ?? null,
    () => null,
  );
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Packs an album and saves it once it's done. */
export async function downloadAlbum(id: string) {
  if (packing.has(id)) return;
  set(id, 0);
  try {
    const start = await fetch(`/api/events/${id}/download`, { method: "POST" });
    const { url, error } = await start.json();
    if (!start.ok) {
      notify(plainError(error));
      return;
    }
    let lost = 0;
    for (let round = 0; ; round++) {
      await wait(round < 4 ? 700 : 2000);
      const answer = await fetch(url).catch(() => null);
      const data = await answer?.json().catch(() => null);
      if (!answer || !data) {
        // The wifi can drop for a bit. The packing doesn't stop for that.
        if (++lost > 20) throw new Error("Lost the connection");
        continue;
      }
      lost = 0;
      if (!answer.ok) {
        notify(plainError(data.error));
        return;
      }
      if (data.link) {
        saveFile(data.link);
        notify("It's in your downloads.");
        return;
      }
      set(id, data.progress);
    }
  } catch {
    notify("That didn't work. Try again?");
  } finally {
    set(id, null);
  }
}
