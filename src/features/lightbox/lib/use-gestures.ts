"use client";

import {
  type PointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import type { createLightboxZoom, Point } from "./zoom";

/** A flick has to go somewhere, or any quick touch would be one. */
const FLICK = 24;
const DOUBLE_TAP_MS = 300;

/** Where you're holding the photo. `slide` is sideways, to the next one. */
export type Hand = { slide: number; x: number; y: number; turn: number };
const EMPTY: Hand = { slide: 0, x: 0, y: 0, turn: 0 };

type Mode =
  | "none"
  | "swipe"
  | "carry"
  | "zoom"
  /** What's left of a pinch. It does nothing until you let go. */
  | "spent";

/** The details and the buttons aren't part of the photo. */
const elsewhere = (target: EventTarget | null) =>
  Boolean((target as Element | null)?.closest("[data-no-gesture]"));

/**
 * Swipe to the next photo, carry one away to close it, pinch, scroll or double
 * tap to zoom.
 */
export function useGestures({
  root,
  stage,
  zoom,
  canZoom,
  width,
  height,
  isFirst,
  isLast,
  settleMs,
  isLeaving,
  onStep,
  onClose,
}: {
  root: RefObject<HTMLElement | null>;
  stage: RefObject<HTMLElement | null>;
  zoom: ReturnType<typeof createLightboxZoom>;
  canZoom: boolean;
  width: number;
  height: number;
  isFirst: boolean;
  isLast: boolean;
  settleMs: number;
  /** Flying back to the wall. Nobody's holding it any more. */
  isLeaving: () => boolean;
  onStep: (step: number) => void;
  onClose: (hand: Hand) => void;
}) {
  const [hand, setHand] = useState(EMPTY);
  /** Going back to its place after you let go. */
  const [settling, setSettling] = useState(false);
  const pointers = useRef(new Map<number, Point>());
  const start = useRef({ x: 0, y: 0, at: 0, mouse: false });
  const mode = useRef<Mode>("none");
  const moved = useRef(false);
  const lastTap = useRef({ x: 0, y: 0, at: 0 });

  useEffect(() => {
    if (!settling) return;
    const timer = setTimeout(() => setSettling(false), settleMs);
    return () => clearTimeout(timer);
  }, [settling, settleMs]);

  const release = useCallback(() => {
    pointers.current.clear();
    mode.current = "none";
    setHand(EMPTY);
    setSettling(false);
  }, []);
  const settle = () => {
    release();
    setSettling(true);
  };

  const onPointerDown = (event: PointerEvent) => {
    if (elsewhere(event.target) || event.button !== 0 || isLeaving()) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, point);
    const fingers = [...pointers.current.values()];
    setSettling(false);
    if (fingers.length === 1) {
      mode.current = "none";
      moved.current = false;
      const mouse = event.pointerType === "mouse";
      start.current = { ...point, at: performance.now(), mouse };
      // Catches it if it was still going.
      if (zoom.zoomed) zoom.grab(fingers);
      return;
    }
    // A second finger makes it a pinch, whatever the first one was up to.
    if (mode.current === "swipe" || mode.current === "carry") {
      setSettling(true);
      setHand(EMPTY);
    }
    moved.current = true;
    mode.current = canZoom ? "zoom" : "spent";
    if (canZoom) zoom.grab(fingers);
  };

  const onPointerMove = (event: PointerEvent) => {
    const tracked = pointers.current.get(event.pointerId);
    if (!tracked || isLeaving()) return;
    tracked.x = event.clientX;
    tracked.y = event.clientY;
    const fingers = [...pointers.current.values()];
    const dx = event.clientX - start.current.x;
    const dy = event.clientY - start.current.y;
    const far = Math.max(Math.abs(dx), Math.abs(dy));
    if (far > 6) moved.current = true;
    if (mode.current === "none" && moved.current && zoom.zoomed) {
      mode.current = "zoom";
      // From here, so it doesn't skip the bit that told us.
      zoom.grab(fingers);
    } else if (mode.current === "none" && far > 8) {
      mode.current = Math.abs(dx) > Math.abs(dy) ? "swipe" : "carry";
    }
    if (mode.current === "zoom") zoom.drag(fingers, performance.now());
    else if (mode.current === "swipe") {
      const atEdge = dx > 0 ? isFirst : isLast;
      setHand({ ...EMPTY, slide: atEdge ? dx * 0.3 : dx });
    } else if (mode.current === "carry") {
      // Held by its left half it swings one way, by its right half the other.
      const grip = (start.current.x - width / 2) / (width / 2);
      const turn = (dx / width) * 16 + (dy / height) * grip * 14;
      setHand({ slide: 0, x: dx, y: dy, turn });
    }
  };

  const onTap = (point: Point) => {
    const now = performance.now();
    const before = lastTap.current;
    const isDouble =
      !start.current.mouse &&
      canZoom &&
      now - before.at < DOUBLE_TAP_MS &&
      Math.hypot(point.x - before.x, point.y - before.y) < 30;
    lastTap.current = { ...point, at: isDouble ? 0 : now };
    if (isDouble) zoom.toggle(point.x, point.y);
    else if (zoom.zoomed) zoom.settle();
  };

  const onPointerUp = (event: PointerEvent) => {
    if (!pointers.current.delete(event.pointerId) || isLeaving()) return;
    const left = [...pointers.current.values()];
    if (left.length > 0) {
      if (mode.current !== "zoom") return;
      // The finger that stays keeps hold of a zoomed photo. If it isn't zoomed
      // any more, that finger must not turn into a swipe.
      if (zoom.zoomed) return zoom.grab(left);
      mode.current = "spent";
      return zoom.settle();
    }
    const dx = event.clientX - start.current.x;
    const dy = event.clientY - start.current.y;
    const time = Math.max(1, performance.now() - start.current.at);
    const flicked = (way: number, speed: number) =>
      Math.abs(way) > FLICK && Math.abs(way) / time > speed;
    const was = mode.current;
    mode.current = "none";
    if (was === "swipe") {
      const blocked = dx < 0 ? isLast : isFirst;
      const enough = Math.abs(dx) > width * 0.22 || flicked(dx, 0.45);
      if (enough && !blocked) onStep(dx < 0 ? 1 : -1);
      else settle();
    } else if (was === "carry") {
      if (Math.abs(dy) > 110 || flicked(dy, 0.6)) onClose(hand);
      else settle();
    } else if (was === "zoom") zoom.drop(performance.now());
    else if (was === "none" && !moved.current) {
      onTap({ x: event.clientX, y: event.clientY });
    }
  };

  // Taken away isn't let go: never navigate, close or zoom.
  const onPointerCancel = (event: PointerEvent) => {
    if (!pointers.current.has(event.pointerId)) return;
    zoom.settle();
    if (!isLeaving()) settle();
  };

  // The browser answers a trackpad pinch by zooming the whole page, and a
  // sideways scroll by leaving it. Only a listener that isn't passive can say
  // no, and React's are.
  const mayZoom = (target: EventTarget | null) =>
    canZoom &&
    pointers.current.size === 0 &&
    !isLeaving() &&
    !elsewhere(target);
  const onWheel = useEffectEvent((event: WheelEvent) => {
    // Menus and details still scroll.
    if (!event.ctrlKey && !stage.current?.contains(event.target as Node)) {
      return;
    }
    event.preventDefault();
    if (mayZoom(event.target)) zoom.wheel(event);
  });
  // Safari has its own events for it. On an iPhone they come on top of the
  // touches, which are dealt with already.
  const pinched = useRef(1);
  const onSafariPinch = useEffectEvent((event: Event) => {
    event.preventDefault();
    const { scale, clientX, clientY } = event as Event & {
      scale: number;
      clientX: number;
      clientY: number;
    };
    if (event.type === "gesturestart") pinched.current = 1;
    else if (mayZoom(event.target) && scale > 0) {
      zoom.squeeze(scale / pinched.current, clientX, clientY);
      pinched.current = scale;
    }
  });
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    const stop = new AbortController();
    const options = { passive: false, signal: stop.signal };
    node.addEventListener("wheel", (event) => onWheel(event), options);
    for (const name of ["gesturestart", "gesturechange"]) {
      node.addEventListener(name, (event) => onSafariPinch(event), options);
    }
    return () => stop.abort();
  }, [root]);

  return {
    hand,
    settling,
    release,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onLostPointerCapture: onPointerCancel,
      onDoubleClick: (event: React.MouseEvent) => {
        // Phones send this for a double tap too, which is done by now.
        if (elsewhere(event.target) || !canZoom || !start.current.mouse) return;
        if (!isLeaving()) zoom.toggle(event.clientX, event.clientY);
      },
    },
  };
}
