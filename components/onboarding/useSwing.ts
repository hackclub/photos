"use client";

import { type RefObject, useCallback, useEffect, useRef } from "react";
import { loose, plain } from "@/components/motion/jiggle";

/** Loose sideways, tight up and down: something heavy on a cord. */
const SWING = { k: 34, c: 2.3 };
const BOUNCE = { k: 150, c: 13 };
const UP = -1100;

/**
 * Hangs an element from the top of the screen. It drops in, swings when you
 * kick or pull it, and goes back up when `up` is true. Sleeps when it hangs
 * still, and only ever writes `transform`.
 */
export function useSwing(ref: RefObject<HTMLElement | null>, up: boolean) {
  const at = useRef({ a: 9, va: 0, y: UP, vy: 0, up: true });
  const pull = useRef<{ x: number; y: number; a: number; dy: number } | null>(
    null,
  );
  const frame = useRef(0);
  const before = useRef(0);

  const wake = useCallback(() => {
    if (frame.current) return;
    before.current = performance.now();
    const tick = (now: number) => {
      const node = ref.current;
      frame.current = 0;
      if (!node) return;
      const s = at.current;
      const dt = Math.min(
        0.034,
        Math.max(0.001, (now - before.current) / 1000),
      );
      before.current = now;
      const goalY = s.up ? UP : 0;
      const hand = pull.current;
      for (let i = 0; i < 2; i++) {
        const h = dt / 2;
        const goalA = hand ? hand.a : 0;
        // In your hand it follows; let go and it's a pendulum again.
        const k = hand ? 260 : SWING.k;
        const c = hand ? 26 : SWING.c;
        s.va += (-k * (s.a - goalA) - c * s.va) * h;
        s.a += s.va * h;
        s.vy +=
          (-BOUNCE.k * (s.y - goalY - (hand?.dy ?? 0)) - BOUNCE.c * s.vy) * h;
        s.y += s.vy * h;
      }
      const quiet =
        !hand &&
        Math.abs(s.a) < 0.04 &&
        Math.abs(s.va) < 0.25 &&
        Math.abs(s.y - goalY) < 0.3 &&
        Math.abs(s.vy) < 3;
      if (quiet) {
        s.a = s.va = s.vy = 0;
        s.y = goalY;
      }
      node.style.transform = `translate3d(0,${s.y.toFixed(1)}px,0) rotate(${s.a.toFixed(2)}deg)`;
      if (!quiet) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }, [ref]);

  useEffect(() => {
    const s = at.current;
    if (plain()) {
      if (ref.current) {
        ref.current.style.transform = up ? `translate3d(0,${UP}px,0)` : "none";
      }
      return;
    }
    s.up = up;
    if (!up) s.va += 60;
    wake();
  }, [up, wake, ref]);
  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    },
    [],
  );

  /** Turn speed in degrees a second, and a push down in pixels a second. */
  const kick = useCallback(
    (turn: number, down = 0) => {
      if (plain()) return;
      at.current.va += turn * loose();
      at.current.vy += down * loose();
      wake();
    },
    [wake],
  );

  const grab = {
    onPointerDown: (event: React.PointerEvent) => {
      if (plain() || event.button) return;
      if ((event.target as HTMLElement).closest("input")) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      pull.current = {
        x: event.clientX,
        y: event.clientY,
        a: at.current.a,
        dy: 0,
      };
    },
    onPointerMove: (event: React.PointerEvent) => {
      const hand = pull.current;
      if (!hand) return;
      hand.a = Math.max(-38, Math.min(38, (hand.x - event.clientX) * 0.075));
      hand.dy = Math.max(-30, Math.min(70, (event.clientY - hand.y) * 0.3));
      wake();
    },
    onPointerUp: () => {
      pull.current = null;
      wake();
    },
    onPointerCancel: () => {
      pull.current = null;
      wake();
    },
  };
  return { kick, grab };
}
