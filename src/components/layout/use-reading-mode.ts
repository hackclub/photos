"use client";

import { useEffect } from "react";
import { usePlain } from "@/components/motion/use-jiggle";

/** Ignore jitter, and the first bit of the page. */
const STEP = 10;
const TOP = 96;

/**
 * Scrolling down means looking at photos, so the bars slide away; scrolling up
 * brings them back. Sets one attribute and leaves the rest to CSS, so React
 * does nothing while you scroll.
 */
export function useReadingMode() {
  const calm = usePlain();
  useEffect(() => {
    // Bars that come and go are motion too: they stay put.
    if (calm) return;
    const root = document.documentElement;
    let last = window.scrollY;
    let reading = false;
    // Even writing the same thing again makes the browser check the whole page.
    const set = (next: boolean) => {
      if (next === reading) return;
      reading = next;
      root.toggleAttribute("data-reading", next);
    };
    const onScroll = () => {
      // The viewer locks the page; whatever scrolls then isn't the reader.
      if (document.body.style.overflow === "hidden") return;
      const now = Math.max(0, window.scrollY);
      // Resizing photos scrolls to keep your place; that isn't reading either.
      if (root.dataset.resizing !== undefined) {
        last = now;
        return;
      }
      if (now < TOP) set(false);
      else if (now > last + STEP) set(true);
      else if (now < last - STEP) set(false);
      else return;
      last = now;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      set(false);
    };
  }, [calm]);
}
