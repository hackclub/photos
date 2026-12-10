"use client";

import { IconCheck } from "@tabler/icons-react";
import type { RefObject } from "react";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { cn } from "@/lib/cn";

/**
 * Circular camera preview with a thin guide ring. `progress` (0..1) fills the
 * ring while frames are being captured; `done` swaps the video for a check.
 */
export function FaceCamera({
  videoRef,
  canvasRef,
  ready,
  starting,
  progress = 0,
  done = false,
  className,
}: {
  videoRef: RefObject<HTMLVideoElement | null>;
  /** Canvas the live face mesh is painted on. */
  canvasRef?: RefObject<HTMLCanvasElement | null>;
  ready: boolean;
  starting?: boolean;
  progress?: number;
  done?: boolean;
  className?: string;
}) {
  const circumference = 2 * Math.PI * 48;
  return (
    <div className={cn("relative mx-auto aspect-square", className)}>
      <div className="absolute inset-[6%] overflow-hidden rounded-full bg-canvas">
        <video
          ref={videoRef}
          muted
          playsInline
          className={cn(
            "h-full w-full scale-x-[-1] object-cover transition-opacity duration-300",
            ready && !done ? "opacity-100" : "opacity-0",
          )}
        />
        {canvasRef ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 scale-x-[-1]"
          >
            <canvas ref={canvasRef} className="h-full w-full" />
          </div>
        ) : null}
        <div className="absolute inset-0 flex items-center justify-center text-ink-3">
          {done ? (
            <IconCheck size={44} stroke={1.5} className="text-ink" />
          ) : !ready && starting ? (
            <LoadingSpinner size="lg" />
          ) : null}
        </div>
      </div>
      <svg
        viewBox="0 0 100 100"
        className="pointer-events-none absolute inset-0 -rotate-90"
        aria-hidden="true"
      >
        <circle
          cx="50"
          cy="50"
          r="48"
          fill="none"
          stroke="currentColor"
          className="text-line"
          strokeWidth="0.8"
        />
        <circle
          cx="50"
          cy="50"
          r="48"
          fill="none"
          stroke="currentColor"
          className="text-ink transition-[stroke-dashoffset] duration-300 ease-out motion-reduce:transition-none"
          strokeWidth="1.2"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - (done ? 1 : progress))}
        />
      </svg>
    </div>
  );
}
