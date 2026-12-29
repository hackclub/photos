"use client";

import { useEffect, useRef } from "react";
import { usePlain } from "@/components/motion/useJiggle";
import { cn } from "@/lib/cn";

export type Mood =
  | "hi"
  | "ahead"
  | "left"
  | "right"
  | "happy"
  | "oops"
  | "sad"
  | "asleep";

/**
 * The little face that shows you what to do. It looks where you should look,
 * and otherwise it watches the cursor.
 */
export function Doodle({
  mood = "hi",
  className = "size-32",
}: {
  mood?: Mood;
  className?: string;
}) {
  const face = useRef<SVGSVGElement>(null);
  const calm = usePlain();
  useEffect(() => {
    if (mood !== "hi" || calm) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches)
      return;
    const onMove = (event: PointerEvent) => {
      const node = face.current;
      if (!node) return;
      const box = node.getBoundingClientRect();
      const dx = event.clientX - box.x - box.width / 2;
      const dy = event.clientY - box.y - box.height / 2;
      const far = Math.hypot(dx, dy) || 1;
      const reach = Math.min(1, far / 160);
      node.style.setProperty(
        "--lx",
        `${((dx / far) * reach * 9).toFixed(1)}px`,
      );
      node.style.setProperty(
        "--ly",
        `${((dy / far) * reach * 7).toFixed(1)}px`,
      );
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [mood, calm]);
  return (
    <svg
      ref={face}
      viewBox="0 0 120 120"
      aria-hidden="true"
      data-mood={mood}
      className={cn("doodle overflow-visible text-ink", className)}
      fill="none"
      stroke="currentColor"
      strokeWidth="5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <g className="doodle-head">
        <path d="M59 17c27-2 42 16 42 43 0 28-16 47-41 47-26 0-42-17-42-46 0-26 14-42 41-44z" />
        <path d="M18 57c-8-3-11 3-10 9s7 9 12 6M102 57c8-3 11 3 10 9s-7 9-12 6" />
        <path d="M47 18c0-8 5-12 11-12M60 16c2-8 9-11 16-8" />
        <g className="doodle-face">
          <path
            className="doodle-brows"
            d={
              mood === "sad"
                ? "M35 45q9-1 14-7M71 38q5 6 14 7"
                : "M36 43q7-5 14-1M70 42q7-4 14 1"
            }
          />
          {mood === "asleep" ? (
            <path d="M37 58q7 6 14 0M69 58q7 6 14 0" />
          ) : (
            <g className="doodle-eyes" fill="currentColor" stroke="none">
              <ellipse cx="44" cy="57" rx="4.4" ry="6" />
              <ellipse cx="76" cy="57" rx="4.4" ry="6" />
            </g>
          )}
          <path d="M60 60q6 9-3 11" />
          {mood === "happy" ? (
            <path d="M42 80h36q-2 17-18 17T42 80z" fill="currentColor" />
          ) : mood === "oops" ? (
            <path d="M45 90q5-7 10-1t10 0 10 0" />
          ) : mood === "sad" ? (
            <>
              <path d="M47 89q13-12 26 0" />
              <path
                className="doodle-tear"
                d="M83 69q-5 7 0 9 5-2 0-9z"
                fill="currentColor"
                strokeWidth="2"
              />
            </>
          ) : (
            <path d="M45 83q15 11 30-1" />
          )}
        </g>
      </g>
    </svg>
  );
}
