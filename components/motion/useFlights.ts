"use client";

import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";
import { arrive, leave, reflow, type Spots, spotsIn } from "./flights";
import { clear, lay } from "./physics";

/** Photos inside `ref` fly in from the last page, and on to the next one. */
export function useFlights(ref: RefObject<HTMLElement | null>, ready = true) {
  const played = useRef(false);
  useLayoutEffect(() => {
    if (!ready || played.current || !ref.current) return;
    played.current = true;
    arrive(ref.current);
  }, [ready, ref]);
  useLayoutEffect(() => {
    const node = ref.current;
    const mountedAt = performance.now();
    return () => {
      // Strict Mode's rehearsal unmount isn't leaving.
      if (node && performance.now() - mountedAt > 60) leave(node);
    };
  }, [ref]);
}

/**
 * Photos inside `ref` lie on the physics table. `grow` is how many pixels the
 * one you point at grows by.
 */
export function useTable(ref: RefObject<HTMLElement | null>, grow: number) {
  // After every render: that's when things get a new place.
  useLayoutEffect(() => {
    if (ref.current) lay(ref.current, grow);
  });
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(() => lay(node, grow));
    observer.observe(node);
    return () => {
      observer.disconnect();
      clear(node);
    };
  }, [ref, grow]);
}

/**
 * Call the returned function right before a state change that moves things
 * around; the next render plays the move.
 */
export function useReflow(ref: RefObject<HTMLElement | null>) {
  const before = useRef<{
    spots: Spots;
    at: number;
    origin?: { x: number; y: number } | null;
  } | null>(null);
  useLayoutEffect(() => {
    const from = before.current;
    before.current = null;
    if (from && ref.current && performance.now() - from.at < 250) {
      reflow(ref.current, from.spots, from.origin);
    }
  });
  return useCallback(
    (origin?: { x: number; y: number } | null) => {
      if (!ref.current) return;
      before.current = {
        spots: spotsIn(ref.current),
        at: performance.now(),
        origin,
      };
    },
    [ref],
  );
}
