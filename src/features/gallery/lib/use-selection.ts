"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { MediaItem } from "@/lib/media-types";

/** Which photos you picked, in that order. Shift picks everything in between. */
export function useSelection(items: readonly MediaItem[]) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const last = useRef<string | null>(null);
  const latest = useRef(items);
  useLayoutEffect(() => {
    latest.current = items;
  }, [items]);

  // The same function all the time, or every tile would draw again.
  const toggle = useCallback((item: MediaItem, range: boolean) => {
    const list = latest.current;
    const from = list.findIndex(({ id }) => id === last.current);
    const to = list.findIndex(({ id }) => id === item.id);
    last.current = item.id;
    setPicked((now) => {
      const next = new Set(now);
      if (range && from >= 0 && to >= 0) {
        const between = list.slice(Math.min(from, to), Math.max(from, to) + 1);
        for (const { id } of between) next.add(id);
      } else if (!next.delete(item.id)) next.add(item.id);
      return next;
    });
  }, []);
  const clear = useCallback(() => setPicked(new Set()), []);

  return {
    picked,
    items: items.filter((item) => picked.has(item.id)),
    clear,
    toggle,
  };
}
