"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { useStretch } from "@/components/motion/use-stretch";
import { cn } from "@/lib/cn";

/** A pill with a cream thumb that runs to whichever option is picked. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: readonly { value: T; label: string }[];
  className?: string;
}) {
  const index = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const thumb = useRef<HTMLSpanElement>(null);
  const [place, setPlace] = useState<{ x: number; w: number } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: labels set the width
  useLayoutEffect(() => {
    const option = thumb.current?.parentElement?.children[index + 1];
    if (option instanceof HTMLElement && option.offsetWidth) {
      setPlace({ x: option.offsetLeft, w: option.offsetWidth });
    }
  }, [index, options.length]);
  useStretch(thumb, place);
  return (
    <div
      className={cn(
        "relative inline-grid auto-cols-fr grid-flow-col rounded-full bg-raised p-1",
        className,
      )}
    >
      <span
        ref={thumb}
        aria-hidden="true"
        className="absolute inset-y-1 rounded-full bg-ink"
        style={
          place
            ? { left: place.x, width: place.w }
            : {
                left: `calc(0.25rem + (100% - 0.5rem) * ${index / options.length})`,
                width: `calc((100% - 0.5rem) / ${options.length})`,
              }
        }
      />
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          aria-pressed={value === option.value}
          className="relative h-8 whitespace-nowrap rounded-full px-4 text-[13px] font-bold text-ink-2 transition-colors duration-150 hover:text-ink aria-pressed:text-outline"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
