"use client";

import type { Jiggle } from "@/components/motion/jiggle";
import { setJiggle } from "@/components/motion/jiggle";
import { useDeviceCalm, usePickedJiggle } from "@/components/motion/useJiggle";
import { Segmented } from "@/components/ui/kit";

const OPTIONS: { value: Jiggle; label: string; hint: string }[] = [
  { value: "none", label: "None", hint: "Nothing moves." },
  {
    value: "little",
    label: "A little",
    hint: "Things slide and fade, but nothing bounces.",
  },
  {
    value: "some",
    label: "Some",
    hint: "Photos fly around, but stay put while you scroll.",
  },
  {
    value: "full",
    label: "Full",
    hint: "Everything wobbles, even when you scroll. Not for sensitive stomachs.",
  },
];

/** How much this device jiggles. You see it the moment you pick. */
export function JigglePicker({ small = false }: { small?: boolean }) {
  const picked = usePickedJiggle();
  const calm = useDeviceCalm();
  if (calm) {
    return (
      <p className="text-sm text-ink-2">
        Off, because your device asks for less motion.
      </p>
    );
  }
  return (
    <div>
      <Segmented
        value={picked}
        onChange={setJiggle}
        options={OPTIONS}
        className={
          small
            ? "w-full bg-surface [&>button]:px-1"
            : "max-sm:w-full max-sm:[&>button]:px-2"
        }
      />
      {small ? null : (
        <p aria-live="polite" className="mt-2 min-h-10 text-sm text-ink-2">
          {OPTIONS.find((option) => option.value === picked)?.hint}
        </p>
      )}
    </div>
  );
}

/** Do you like jiggle? */
export function Jello({ className }: { className?: string }) {
  const calm = useDeviceCalm();
  return (
    <img
      src={calm ? "/jello-still.webp" : "/jello.webp"}
      alt="B.O.B. the blue blob holding a wobbling green jello"
      width={312}
      height={296}
      className={className}
    />
  );
}
