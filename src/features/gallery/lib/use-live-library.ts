"use client";

import { useEffect, useRef } from "react";
import {
  getLibraryLivePage,
  type LibraryQuery,
} from "@/features/gallery/actions";
import { mergeLibraryLivePage } from "@/features/gallery/live";
import { PHOTOS_UPLOADED_EVENT } from "@/features/uploads/lib/upload-events";
import type { MediaItem } from "@/lib/media-types";

type Options = Pick<LibraryQuery, "scope" | "filters" | "sort" | "order"> & {
  enabled?: boolean;
  /** Initial server-rendered identity; detects logout/account changes on first poll. */
  viewerId: string | null;
  /** Current loaded IDs, used to detect a burst larger than the first window. */
  currentIds: readonly string[];
  onItems: (update: (current: MediaItem[]) => MediaItem[]) => void;
  /** Reset pagination; also clear selection/lightbox/extra caches when invalidated. */
  onResync: (nextCursor: string | null, reset: boolean) => void;
};

/**
 * Database-backed polling, not an event stream. No process-local bus or Redis is
 * required, so updates made by another browser/worker are reconciled as well.
 */
export function useLiveLibrary({
  scope,
  filters,
  sort,
  order = "desc",
  enabled = true,
  viewerId,
  currentIds,
  onItems,
  onResync,
}: Options) {
  const callbacks = useRef({ onItems, onResync, currentIds });
  useEffect(() => {
    callbacks.current = { onItems, onResync, currentIds };
  }, [onItems, onResync, currentIds]);
  // Serialize the query so object identity changes don't restart the poller.
  const queryKey = JSON.stringify({ scope, filters, order });

  useEffect(() => {
    if (!enabled || sort !== "uploaded") return;
    const query = JSON.parse(queryKey) as Pick<
      LibraryQuery,
      "scope" | "filters" | "order"
    >;
    let disposed = false;
    let running = false;
    let rerun = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    let permissionKey: string | null = null;
    let lastViewerId = viewerId;
    let lastSuccess = Date.now();
    let expired = false;

    const clearCached = () => {
      if (expired) return;
      expired = true;
      callbacks.current.onItems(() => []);
      callbacks.current.onResync(null, true);
    };
    const schedule = (delay: number) => {
      clearTimeout(timer);
      if (!disposed) timer = setTimeout(() => void poll(), delay);
    };
    const poll = async () => {
      if (disposed || running) return;
      if (Date.now() - lastSuccess >= 60_000) clearCached();
      if (document.visibilityState === "hidden" || !navigator.onLine) {
        schedule(15_000);
        return;
      }
      running = true;
      try {
        const page = await getLibraryLivePage(query);
        if (disposed) return;
        const reset =
          expired ||
          page.viewerId !== lastViewerId ||
          (permissionKey !== null && permissionKey !== page.permissionKey);
        permissionKey = page.permissionKey;
        lastViewerId = page.viewerId;
        const ids = new Set(callbacks.current.currentIds);
        const headGap =
          page.nextCursor !== null &&
          (ids.size < 160 || !page.items.some((item) => ids.has(item.id)));
        callbacks.current.onItems((current) =>
          mergeLibraryLivePage(current, page, order, reset),
        );
        // A >160-row burst has no overlap with loaded history: restart forward
        // pagination at the new head without throwing the historical rows away.
        if (reset || headGap)
          callbacks.current.onResync(page.nextCursor, reset);
        expired = false;
        failures = 0;
        lastSuccess = Date.now();
      } catch {
        // Keep brief outages from flashing the grid, but don't retain stale
        // private rows indefinitely when authorization cannot be checked.
        failures += 1;
        if (Date.now() - lastSuccess >= 60_000) clearCached();
      } finally {
        running = false;
        schedule(
          rerun
            ? 0
            : Math.min(60_000, 15_000 * 2 ** Math.min(failures, 2)) +
                Math.random() * 1_000,
        );
        rerun = false;
      }
    };
    const resume = () => {
      clearTimeout(timer);
      if (running) {
        rerun = true;
        return;
      }
      void poll();
    };
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    window.addEventListener("focus", resume);
    window.addEventListener(PHOTOS_UPLOADED_EVENT, resume);
    schedule(0);
    return () => {
      disposed = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
      window.removeEventListener("focus", resume);
      window.removeEventListener(PHOTOS_UPLOADED_EVENT, resume);
    };
  }, [enabled, sort, order, queryKey, viewerId]);
}
