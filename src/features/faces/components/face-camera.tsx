"use client";

import { type RefObject, useEffect, useRef } from "react";
import { still } from "@/components/motion/flights";
import { Spinner } from "@/components/ui/spinner";
import type { GuideState } from "@/features/faces/lib/capture";
import { cn } from "@/lib/cn";
import { Doodle, type Mood } from "./doodle";

/**
 * You, as a photo that isn't finished yet. The outline of your face is drawn
 * over the picture as the scan goes on (see `capture.ts`), and the photo turns
 * the way your head should.
 */
export function FaceCamera({
  videoRef,
  canvasRef,
  live,
  starting,
  guide,
  className,
}: {
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  /** There's a picture to see. */
  live: boolean;
  starting: boolean;
  /** Null when no scan is running. */
  guide: GuideState | null;
  className?: string;
}) {
  const print = useRef<HTMLDivElement>(null);
  const progress = guide?.progress ?? 0;
  // A little kick for every picture it takes.
  useEffect(() => {
    if (progress <= 0 || still()) return;
    print.current?.animate(
      [
        { scale: 1 },
        { scale: 0.965, offset: 0.25 },
        { scale: 1.015, offset: 0.65 },
        { scale: 1 },
      ],
      { duration: 300, easing: "ease-out" },
    );
  }, [progress]);

  const pose = guide?.pose ?? "ahead";
  const mood: Mood = progress >= 1 ? "happy" : pose;
  return (
    <div className="flex w-full flex-col items-center">
      <div className="flex min-h-18 w-full max-w-sm items-center gap-3">
        <Doodle mood={guide ? mood : "hi"} className="size-16 shrink-0" />
        <div className="min-w-0" aria-live="polite">
          <p className="lettering text-xl leading-tight text-ink">
            {guide ? guide.message : live ? "Hi!" : "One sec"}
          </p>
          <p className="min-h-5 text-sm text-ink-2">{guide?.hint}</p>
        </div>
      </div>
      <div className={cn("mt-3 [perspective:900px]", className)}>
        <div
          ref={print}
          data-pose={pose}
          className="scan-print relative aspect-[4/5] overflow-hidden rounded-xl bg-raised"
        >
          <video
            ref={videoRef}
            muted
            playsInline
            className={cn(
              "absolute inset-0 size-full scale-x-[-1] object-cover transition-opacity duration-300",
              live ? "opacity-100" : "opacity-0",
            )}
          />
          <canvas
            ref={canvasRef}
            className="pointer-events-none absolute inset-0 size-full scale-x-[-1]"
          />
          {guide?.countdown ? (
            <span
              key={guide.countdown}
              className="lettering animate-pop absolute inset-x-0 bottom-3 text-center text-7xl text-ink [text-shadow:0_3px_16px_rgb(0_0_0/0.7)]"
            >
              {guide.countdown}
            </span>
          ) : null}
          {starting && !live ? (
            <span className="absolute inset-0 flex items-center justify-center">
              <Spinner size="lg" />
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}
