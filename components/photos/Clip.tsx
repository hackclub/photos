"use client";

import { type ComponentProps, useEffect, useRef } from "react";
import { still } from "@/components/motion/flights";

/** A video that starts by itself, unless someone asked for less motion. */
export function Clip(props: ComponentProps<"video">) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const node = video.current;
    if (!node || still()) return;
    node.loop = true;
    // The browser may say no; the play button is right there.
    void node.play().catch(() => {});
  }, []);
  // biome-ignore lint/a11y/useMediaCaption: user uploads have no captions
  return <video ref={video} controls playsInline {...props} />;
}
