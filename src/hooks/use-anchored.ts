"use client";

import { type RefObject, useLayoutEffect } from "react";

const EDGE = 12;

/**
 * Keeps an open popover next to what it belongs to. Browsers with CSS anchors
 * do it by themselves (see `.popover`); this is for the others.
 */
export function useAnchored(
  anchor: RefObject<HTMLElement | null>,
  popover: RefObject<HTMLElement | null>,
  open: boolean,
) {
  useLayoutEffect(() => {
    if (!open || CSS.supports("position-area", "bottom")) return;
    const follow = () => {
      const from = anchor.current?.getBoundingClientRect();
      const box = popover.current;
      if (!from || !box) return;
      const toRight = from.left + from.width / 2 > window.innerWidth / 2;
      const left = toRight ? from.right - box.offsetWidth : from.left;
      box.style.left = `${Math.max(EDGE, Math.min(left, window.innerWidth - box.offsetWidth - EDGE))}px`;
      box.style.top = `${Math.max(EDGE, Math.min(from.bottom + 8, window.innerHeight - box.offsetHeight - EDGE))}px`;
    };
    follow();
    window.addEventListener("scroll", follow, true);
    window.addEventListener("resize", follow);
    return () => {
      window.removeEventListener("scroll", follow, true);
      window.removeEventListener("resize", follow);
    };
  }, [anchor, popover, open]);
}
