"use client";

import { useStill } from "@/components/motion/use-jiggle";

/** Heidi, running. A GIF can't be paused, so with reduced motion she stands. */
export function Heidi(props: {
  width: number;
  height: number;
  className?: string;
  loading?: "lazy";
}) {
  const calm = useStill();
  return (
    <picture className="contents">
      <source
        media="(prefers-reduced-motion: reduce)"
        srcSet="/heidi-still.webp"
      />
      <img
        src={calm ? "/heidi-still.webp" : "/heidi-run-optimized.gif"}
        alt=""
        {...props}
      />
    </picture>
  );
}
