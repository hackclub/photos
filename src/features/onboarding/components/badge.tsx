"use client";

import type { HTMLAttributes } from "react";
import { Doodle, type Mood } from "@/features/faces/components/doodle";

export const NAME_FORM = "name-form";

/** Your name badge. You can write on it, and throw it around. */
export function Badge({
  grab,
  mood,
  name,
  signature,
  locked,
  onName,
  onSubmit,
}: {
  grab: HTMLAttributes<HTMLElement>;
  mood: Mood;
  name: string;
  signature: string;
  locked: boolean;
  onName: (name: string) => void;
  onSubmit: () => void;
}) {
  // Long names get smaller letters.
  const size = 100 / (Math.max(6, name.length || 9) * 0.66);
  return (
    <div
      {...grab}
      className="relative flex w-56 cursor-grab touch-none select-none flex-col items-center rounded-3xl bg-ink px-5 pb-4 pt-8 text-outline md:shadow-[0_30px_60px_-20px_rgb(0_0_0/0.9)] active:cursor-grabbing md:w-72 md:pb-7"
    >
      <span
        aria-hidden="true"
        className="absolute bottom-[calc(100%-1.4rem)] left-1/2 h-[120vh] w-5 -translate-x-1/2 bg-accent"
      />
      <span
        aria-hidden="true"
        className="absolute top-2.5 h-3.5 w-14 rounded-full bg-canvas"
      />
      <div className="flex h-24 items-center justify-center md:h-40">
        <Doodle mood={mood} className="size-24 text-outline md:size-36" />
      </div>
      <p className="lettering mt-3 text-lg leading-none">Hi! I'm</p>
      <form
        id={NAME_FORM}
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
        className="@container w-full"
      >
        <input
          aria-label="Your username"
          value={name}
          readOnly={locked}
          maxLength={20}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          // biome-ignore lint/a11y/noAutofocus: writing your name is the whole step
          autoFocus
          onChange={(event) => onName(event.target.value)}
          placeholder="your name"
          className="lettering mt-1 h-14 w-full bg-transparent text-center leading-none text-outline outline-none placeholder:text-outline/30"
          style={{ fontSize: `min(2.6rem, ${size.toFixed(1)}cqw)` }}
        />
      </form>
      {/* What you type to sign lands right here. */}
      <p
        aria-hidden="true"
        className="lettering flex h-8 w-44 items-end justify-center whitespace-pre border-b-2 border-outline/25 pb-0.5 text-[15px] leading-none text-accent md:w-52 md:text-lg"
      >
        {[...signature].map((letter, i) => (
          <span key={i} className="inked">
            {letter}
          </span>
        ))}
      </p>
    </div>
  );
}
