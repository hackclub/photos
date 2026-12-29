"use client";

import { useRef, useState } from "react";

/**
 * The photo somebody sent you, lying there. Pick it up, wave it around, let
 * go and it falls back. Tap it to see it as big as it gets.
 */
export function SharedPrint({
  src,
  alt,
  width,
  height,
  placeholder,
}: {
  src: string;
  alt: string;
  width: number | null;
  height: number | null;
  placeholder?: string | null;
}) {
  const print = useRef<HTMLButtonElement>(null);
  const grip = useRef<{
    x: number;
    y: number;
    side: number;
    moved: boolean;
  } | null>(null);
  const [big, setBig] = useState(false);
  const ratio = (width || 3) / (height || 2);

  const drop = () => {
    grip.current = null;
    const style = print.current?.style;
    if (!style) return;
    style.transition = "transform 620ms var(--ease-spring)";
    style.transform = "";
  };
  return (
    <>
      <button
        ref={print}
        type="button"
        aria-label="See it bigger"
        className="shared-print relative block cursor-grab touch-none select-none overflow-hidden rounded-xl bg-raised shadow-2xl active:cursor-grabbing"
        style={{
          aspectRatio: ratio,
          width: `min(100%, ${ratio} * (100dvh - 17rem))`,
        }}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          const box = event.currentTarget.getBoundingClientRect();
          grip.current = {
            x: event.clientX,
            y: event.clientY,
            side: (event.clientX - box.x) / box.width - 0.5,
            moved: false,
          };
        }}
        onPointerMove={(event) => {
          const held = grip.current;
          if (!held) return;
          const x = event.clientX - held.x;
          const y = event.clientY - held.y;
          if (!held.moved && Math.hypot(x, y) < 5) return;
          held.moved = true;
          // Held by its left half it swings one way, by its right the other.
          const turn = x * 0.02 + y * held.side * 0.05;
          event.currentTarget.style.transition = "transform 60ms linear";
          event.currentTarget.style.transform = `translate(${x}px, ${y}px) rotate(${turn}deg) scale(1.03)`;
        }}
        onPointerUp={() => {
          const tapped = grip.current && !grip.current.moved;
          drop();
          if (tapped) setBig(true);
        }}
        onPointerCancel={drop}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") setBig(true);
        }}
      >
        {placeholder ? (
          <img
            src={placeholder}
            alt=""
            className="absolute inset-0 size-full object-cover blur-md"
          />
        ) : null}
        <img
          src={src}
          alt={alt}
          draggable={false}
          fetchPriority="high"
          className="relative size-full object-cover"
        />
      </button>
      {big ? (
        <button
          type="button"
          aria-label="Close"
          // biome-ignore lint/a11y/noAutofocus: so Escape and Enter close it
          autoFocus
          onClick={() => setBig(false)}
          onKeyDown={(event) => event.key === "Escape" && setBig(false)}
          className="scrim fixed inset-0 z-[70] flex cursor-zoom-out items-center justify-center bg-black focus-visible:outline-none"
        >
          <img
            src={src}
            alt={alt}
            className="shared-big max-h-full max-w-full object-contain"
          />
        </button>
      ) : null}
    </>
  );
}
