"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { stepLightboxPosition } from "./lightbox-navigation";

/** One retargetable animation, never a queue of one-animation-per-keypress. */
export function useLightboxRail(
  index: number,
  id: string,
  reducedMotion: boolean,
) {
  const [position, setPosition] = useState(index);
  const actual = useRef(index);
  const previousId = useRef(id);

  useLayoutEffect(() => {
    const navigated = previousId.current !== id;
    previousId.current = id;
    // Reordering/live inserts must not move the photo the user is already viewing.
    if (!navigated || reducedMotion) {
      actual.current = index;
      setPosition(index);
      return;
    }
    let frame: number;
    let previousTime = performance.now();
    const tick = (time: number) => {
      actual.current = stepLightboxPosition(
        actual.current,
        index,
        time - previousTime,
      );
      previousTime = time;
      setPosition(actual.current);
      if (actual.current !== index) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [index, id, reducedMotion]);

  return position;
}
