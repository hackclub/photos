"use client";

import { type RefObject, useEffect, useRef } from "react";
import { still } from "@/components/motion/flights";

type Point = { x: number; y: number };
/** How far you pinch for one size, as a ratio. */
const STEP = 1.22;

/**
 * Pinch on a trackpad or touchscreen (or ctrl + wheel) to resize photos. The
 * wall stretches a little with your fingers and then snaps to the next size.
 */
export function usePinch(
  ref: RefObject<HTMLElement | null>,
  onStep: (step: number, at: Point) => void,
) {
  const step = useRef(onStep);
  useEffect(() => {
    step.current = onStep;
  }, [onStep]);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    let ratio = 1;
    let idle: ReturnType<typeof setTimeout> | undefined;
    let coolUntil = 0;

    const release = () => {
      ratio = 1;
      const from = node.style.scale;
      node.style.scale = "";
      if (from) {
        node.animate([{ scale: from }, { scale: 1 }], {
          duration: 260,
          easing: "cubic-bezier(0.22, 1.4, 0.36, 1)",
        });
      }
    };
    const stretch = (next: number, at: Point) => {
      if (performance.now() < coolUntil) return;
      ratio = next;
      if (ratio > STEP || ratio < 1 / STEP) {
        const direction = ratio > 1 ? 1 : -1;
        ratio = 1;
        coolUntil = performance.now() + 140;
        step.current(direction, at);
        return true;
      }
      const box = node.getBoundingClientRect();
      if (!node.style.scale) {
        node.style.transformOrigin = `${at.x - box.left}px ${at.y - box.top}px`;
      }
      if (still()) return;
      node.style.scale = String(1 + (ratio - 1) * 0.3);
    };

    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      // A mouse wheel clicks in big steps, a trackpad in tiny ones.
      const delta = Math.max(-24, Math.min(24, event.deltaY));
      stretch(ratio * Math.exp(-delta * 0.011), {
        x: event.clientX,
        y: event.clientY,
      });
      clearTimeout(idle);
      idle = setTimeout(release, 160);
    };

    let base = 0;
    const spread = (touches: TouchList) =>
      Math.hypot(
        touches[0].clientX - touches[1].clientX,
        touches[0].clientY - touches[1].clientY,
      );
    const onTouch = (event: TouchEvent) => {
      if (event.touches.length !== 2) {
        if (base) release();
        base = 0;
        return;
      }
      const now = spread(event.touches);
      if (!base) {
        base = now;
        return;
      }
      const [a, b] = event.touches;
      const stepped = stretch(now / base, {
        x: (a.clientX + b.clientX) / 2,
        y: (a.clientY + b.clientY) / 2,
      });
      if (stepped) base = now;
    };

    node.addEventListener("wheel", onWheel, { passive: false });
    node.addEventListener("touchstart", onTouch, { passive: true });
    node.addEventListener("touchmove", onTouch, { passive: true });
    node.addEventListener("touchend", onTouch, { passive: true });
    node.addEventListener("touchcancel", onTouch, { passive: true });
    return () => {
      clearTimeout(idle);
      node.removeEventListener("wheel", onWheel);
      node.removeEventListener("touchstart", onTouch);
      node.removeEventListener("touchmove", onTouch);
      node.removeEventListener("touchend", onTouch);
      node.removeEventListener("touchcancel", onTouch);
    };
  }, [ref]);
}
