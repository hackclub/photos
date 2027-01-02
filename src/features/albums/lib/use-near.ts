"use client";

import { type RefObject, startTransition, useEffect, useState } from "react";

const waiting = new WeakMap<Element, () => void>();
let watcher: IntersectionObserver | null = null;
let drawer: IntersectionObserver | null = null;

/** True from when the element first comes within a screen or so of view. */
export function useNear(ref: RefObject<Element | null>, early: boolean) {
  const [near, setNear] = useState(early);
  useEffect(() => {
    const node = ref.current;
    if (near || !node) return;
    // One observer for every pile on the page.
    watcher ??= new IntersectionObserver(
      (entries) => {
        startTransition(() => {
          for (const entry of entries) {
            if (entry.isIntersecting) waiting.get(entry.target)?.();
          }
        });
      },
      { rootMargin: "900px 0px" },
    );
    waiting.set(node, () => setNear(true));
    watcher.observe(node);
    return () => {
      waiting.delete(node);
      watcher?.unobserve(node);
    };
  }, [near, ref]);
  return near;
}

/** Marks piles that are well off screen, so the browser can skip drawing them. */
export function useDrawnWhenClose(ref: RefObject<Element | null>) {
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    drawer ??= new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          entry.target
            .closest("li")
            ?.toggleAttribute("data-far", !entry.isIntersecting);
        }
      },
      { rootMargin: "300px 0px" },
    );
    drawer.observe(node);
    return () => drawer?.unobserve(node);
  }, [ref]);
}

const restless = new Set<() => void>();
let resting: ReturnType<typeof setTimeout> | undefined;
function rested() {
  clearTimeout(resting);
  resting = setTimeout(() => {
    startTransition(() => {
      for (const tell of restless) tell();
    });
    restless.clear();
  }, 220);
}

/** True once the page has stopped scrolling with this pile near. */
export function useRested(near: boolean) {
  const [calm, setCalm] = useState(false);
  useEffect(() => {
    if (!near || calm) return;
    const tell = () => setCalm(true);
    if (restless.size === 0)
      window.addEventListener("scroll", rested, { passive: true });
    restless.add(tell);
    rested();
    return () => {
      restless.delete(tell);
      if (restless.size === 0) window.removeEventListener("scroll", rested);
    };
  }, [near, calm]);
  return calm;
}
