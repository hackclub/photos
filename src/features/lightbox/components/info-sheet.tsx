"use client";

import {
  type HTMLAttributes,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { EASE, TOP } from "@/features/lightbox/lib/geometry";
import { cn } from "@/lib/cn";

export const PANEL_WIDTH = 380;
export const SLIDE_MS = 340;

/** A phone's keyboard covers the bottom of the page. This is how much. */
function useKeyboard(listening: boolean) {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const view = window.visualViewport;
    if (!view || !listening) return;
    const measure = () =>
      setHeight(
        Math.max(
          0,
          Math.round(window.innerHeight - view.height - view.offsetTop),
        ),
      );
    measure();
    view.addEventListener("resize", measure);
    view.addEventListener("scroll", measure);
    return () => {
      view.removeEventListener("resize", measure);
      view.removeEventListener("scroll", measure);
      setHeight(0);
    };
  }, [listening]);
  return height;
}

/**
 * Next to the photo on a computer. On a phone it comes up from the bottom, and
 * you can pull it back down by its top.
 */
export function InfoSheet({
  open,
  ms,
  phone,
  onClose,
  children,
}: {
  open: boolean;
  /** How long it slides. */
  ms: number;
  /** How tall it is on a phone, or null on anything bigger. */
  phone: { height: number; screen: number } | null;
  onClose: () => void;
  children: (drag: HTMLAttributes<HTMLElement>) => ReactNode;
}) {
  const sheet = useRef<HTMLElement>(null);
  const pull = useRef<{ y: number; at: number } | null>(null);
  const keyboard = useKeyboard(open);
  /** Kept around while it slides away. */
  const [used, setUsed] = useState(open);
  useEffect(() => {
    if (open) return setUsed(true);
    const timer = setTimeout(() => setUsed(false), SLIDE_MS + 60);
    return () => clearTimeout(timer);
  }, [open]);

  const slide = (transform: string, transition: string) => {
    if (sheet.current)
      Object.assign(sheet.current.style, { transform, transition });
  };
  const moving = `transform ${SLIDE_MS}ms ${EASE}`;
  const drag: HTMLAttributes<HTMLElement> = {
    onPointerDown: (event) => {
      if (!phone || (event.target as Element).closest("a, button")) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      pull.current = { y: event.clientY, at: performance.now() };
    },
    onPointerMove: (event) => {
      if (!pull.current) return;
      const down = Math.max(-12, event.clientY - pull.current.y);
      slide(`translateY(${down}px)`, "none");
    },
    onPointerUp: (event) => {
      const from = pull.current;
      pull.current = null;
      if (!from) return;
      const down = event.clientY - from.y;
      const speed = down / Math.max(1, performance.now() - from.at);
      const away = down > 90 || speed > 0.5;
      slide(away ? "translateY(100%)" : "none", moving);
      if (away) onClose();
    },
    onPointerCancel: () => {
      pull.current = null;
      slide("none", moving);
    },
  };

  return (
    <aside
      ref={sheet}
      data-no-gesture
      aria-label="About this photo"
      aria-hidden={!open}
      className={cn(
        "absolute z-40 touch-pan-x touch-pan-y select-text bg-surface text-ink",
        phone
          ? "inset-x-0 rounded-t-[28px]"
          : "inset-y-0 right-0 will-change-transform",
      )}
      style={{
        ...(phone
          ? {
              height: Math.min(phone.height, phone.screen - keyboard - TOP),
              bottom: keyboard,
            }
          : { width: PANEL_WIDTH }),
        transform: open
          ? "none"
          : phone
            ? "translateY(100%)"
            : `translateX(${PANEL_WIDTH}px)`,
        // Leaves first, disappears after.
        transition: `transform ${ms}ms ${EASE}, visibility 0s ${open ? 0 : ms}ms`,
        visibility: open ? "visible" : "hidden",
      }}
    >
      {open || used ? children(drag) : null}
    </aside>
  );
}
