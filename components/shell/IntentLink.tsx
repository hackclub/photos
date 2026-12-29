"use client";

import Link from "next/link";
import { type ComponentProps, useRef, useState } from "react";

/**
 * A link that loads the whole next page as soon as you look like you'll press
 * it, so its photos are there the moment you do.
 */
export function IntentLink(props: ComponentProps<typeof Link>) {
  const [wanted, setWanted] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  return (
    <Link
      {...props}
      prefetch={wanted ? true : props.prefetch}
      onPointerEnter={(event) => {
        props.onPointerEnter?.(event);
        // Passing over a grid of albums isn't interest in all of them.
        timer.current = setTimeout(() => setWanted(true), 70);
      }}
      onPointerLeave={(event) => {
        props.onPointerLeave?.(event);
        clearTimeout(timer.current);
      }}
      onPointerDown={(event) => {
        props.onPointerDown?.(event);
        setWanted(true);
      }}
      onFocus={(event) => {
        props.onFocus?.(event);
        setWanted(true);
      }}
    />
  );
}
