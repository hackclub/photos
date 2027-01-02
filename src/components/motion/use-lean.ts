"use client";

import { useEffect } from "react";
import { loose } from "./jiggle";
import { usePlain } from "./use-jiggle";

/**
 * The photo under the cursor leans towards it, like a card you're holding.
 * One listener for the whole app; it only wakes on real mouse movement, so
 * photos passing under a resting cursor while you scroll stay flat.
 */
export function useLean() {
  const calm = usePlain();
  useEffect(() => {
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches)
      return;
    if (calm) return;
    let held: HTMLElement | null = null;
    let box: DOMRect | null = null;
    const drop = () => {
      held?.removeAttribute("data-leaning");
      held = null;
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const next =
        (event.target as Element).closest?.<HTMLElement>("[data-lean]") ?? null;
      if (next !== held) {
        drop();
        held = next;
        box = next?.getBoundingClientRect() ?? null;
        next?.setAttribute("data-leaning", "");
      }
      if (!held || !box) return;
      const x = (event.clientX - box.left) / box.width - 0.5;
      const y = (event.clientY - box.top) / box.height - 0.5;
      const most = 13 * loose();
      held.style.setProperty("--lean-x", `${(-y * most).toFixed(1)}deg`);
      held.style.setProperty("--lean-y", `${(x * most).toFixed(1)}deg`);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("scroll", drop, { passive: true });
    document.documentElement.addEventListener("pointerleave", drop);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", drop);
      document.documentElement.removeEventListener("pointerleave", drop);
      drop();
    };
  }, [calm]);
}
