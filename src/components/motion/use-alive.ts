"use client";

import { useEffect } from "react";
import { lastPress, trackPresses } from "./flights";
import { loose } from "./jiggle";
import { startTable } from "./physics";
import { usePlain } from "./use-jiggle";
import { useLean } from "./use-lean";

const CONTROLS = "a, button, [role=button]";
/** Every icon but the ones that look odd sliding around. */
const FOLLOWS =
  ".tabler-icon:not(.tabler-icon-x, .tabler-icon-plus, .tabler-icon-settings-filled, .tabler-icon-face-id)";
/** Photos and albums have their own physics. */
const NOT = "[data-arrive], [data-photo-id], .maplibregl-map, .wordmark-link";

/**
 * Everything you can press gives a little: icons lean towards the cursor,
 * buttons squash and wobble back, dialogs come out of what opened them and
 * hand-drawn letters hop. One set of listeners for the whole app.
 */
export function useAlive() {
  useLean();
  const calm = usePlain();
  useEffect(() => {
    const stops = [trackPresses(), startTable()];
    if (calm) return () => stops.forEach((stop) => void stop());

    // Icons follow the cursor around inside their button.
    let near: HTMLElement | null = null;
    let icon: SVGElement | null = null;
    let box: DOMRect | null = null;
    const release = () => {
      if (icon) icon.style.translate = "";
      near = null;
      icon = null;
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const target = event.target as Element;
      const control = target.closest?.<HTMLElement>(CONTROLS) ?? null;
      if (control !== near) {
        release();
        near = control;
        icon = control?.querySelector<SVGElement>(FOLLOWS) ?? null;
        box = control?.getBoundingClientRect() ?? null;
        // Menu rows are too wide to lean anywhere.
        if (box && box.width > 260) icon = null;
      }
      if (icon && box) {
        const x = (event.clientX - box.left - box.width / 2) / box.width;
        const y = (event.clientY - box.top - box.height / 2) / box.height;
        icon.style.translate = `${(x * 7 * loose()).toFixed(1)}px ${(y * 6 * loose()).toFixed(1)}px`;
      }
    };

    // Letters hop as the cursor runs over them.
    const onOver = (event: PointerEvent) => {
      const letter = (event.target as HTMLElement).closest?.<HTMLElement>(
        "[data-letter]",
      );
      if (!letter || letter.getAnimations().length > 0) return;
      const tilt = Math.random() > 0.5 ? 1 : -1;
      letter.animate(
        [
          { transform: "none" },
          { transform: "scale(1.2, 0.75)", offset: 0.12 },
          {
            transform: `translateY(-0.5em) rotate(${tilt * 14}deg) scale(0.95, 1.1)`,
            offset: 0.42,
          },
          { transform: "scale(1.15, 0.85)", offset: 0.76 },
          { transform: "none" },
        ],
        { duration: 520, easing: "ease-out" },
      );
    };

    // Let go of a button and it springs back past its own size.
    const onClick = (event: MouseEvent) => {
      const control = (event.target as Element).closest?.<HTMLElement>(
        CONTROLS,
      );
      if (!control || control.closest(NOT)) return;
      const { width, height } = control.getBoundingClientRect();
      if (!width || width > 420 || height > 90) return;
      // The same few pixels on a small button and a wide one.
      const x = Math.min(0.14, 9 / width) * loose();
      const y = Math.min(0.16, 7 / height) * loose();
      control.animate(
        [
          { scale: `${1 - x} ${1 - y}` },
          { scale: `${1 + x} ${1 - y * 0.6}`, offset: 0.25 },
          { scale: `${1 - x * 0.5} ${1 + y * 0.6}`, offset: 0.5 },
          { scale: `${1 + x * 0.25} ${1 - y * 0.2}`, offset: 0.75 },
          { scale: "1 1" },
        ],
        { duration: 480, easing: "ease-out" },
      );
    };

    // Dialogs fly out of whatever opened them.
    const onStart = (event: AnimationEvent) => {
      if (event.animationName !== "sheet-in") return;
      const sheet = event.target as HTMLElement;
      const from = lastPress();
      if (!from) return;
      const place = sheet.getBoundingClientRect();
      const dx = from.x - place.x - place.width / 2;
      const dy = from.y - place.y - place.height / 2;
      sheet.style.animation = "none";
      sheet.animate(
        [
          {
            translate: `${dx}px ${dy}px`,
            scale: 0.12,
            rotate: `${Math.max(-14, Math.min(14, dx / 40))}deg`,
            opacity: 0,
          },
          { opacity: 1, offset: 0.2 },
          { translate: "0 0", scale: 1, rotate: "0deg", opacity: 1 },
        ],
        { duration: 480, easing: "cubic-bezier(0.22, 1.2, 0.36, 1)" },
      );
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerover", onOver, { passive: true });
    window.addEventListener("click", onClick, true);
    window.addEventListener("animationstart", onStart);
    return () => {
      for (const stop of stops) stop();
      release();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerover", onOver);
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("animationstart", onStart);
    };
  }, [calm]);
}
