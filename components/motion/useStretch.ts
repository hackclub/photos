"use client";

import { type RefObject, useLayoutEffect, useRef } from "react";
import { still } from "./flights";

type Place = { x: number; w: number };

/**
 * A marker that runs like a drop of water: the front reaches the new place
 * first, then the back catches up. The element needs `left` and `width` styles.
 */
export function useStretch(
  marker: RefObject<HTMLElement | null>,
  place: Place | null,
) {
  const last = useRef<Place | null>(null);
  const x = place?.x;
  const w = place?.w;
  useLayoutEffect(() => {
    const node = marker.current;
    const to = x === undefined || w === undefined ? null : { x, w };
    if (node && last.current && to && !still()) {
      const current = getComputedStyle(node);
      const from = {
        x: Number.parseFloat(current.left),
        w: Number.parseFloat(current.width),
      };
      const running = node.getAnimations().length > 0;
      const start = running ? from : last.current;
      const left = Math.min(start.x, to.x);
      const right = Math.max(start.x + start.w, to.x + to.w);
      const over = to.x > start.x ? 5 : -5;
      if (start.x !== to.x || start.w !== to.w) {
        for (const old of node.getAnimations()) old.cancel();
        const at = (p: Place) => ({ left: `${p.x}px`, width: `${p.w}px` });
        node.animate(
          [
            { ...at(start), easing: "cubic-bezier(0.3, 0, 0.4, 1)" },
            {
              ...at({ x: left, w: right - left }),
              scale: "1 0.7",
              offset: 0.36,
              easing: "cubic-bezier(0.3, 0, 0.3, 1)",
            },
            {
              ...at({ x: to.x + over, w: to.w - 3 }),
              scale: "1 1.12",
              offset: 0.72,
              easing: "ease-in-out",
            },
            { ...at(to), scale: "1 1" },
          ],
          { duration: 460 },
        );
      }
    }
    last.current = to;
  }, [marker, x, w]);
}
