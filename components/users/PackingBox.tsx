"use client";

import { useLayoutEffect, useRef } from "react";
import { still } from "@/components/motion/flights";

export type BoxState = "open" | "packing" | "ready" | "tipped";
export type BoxPhoto = { id: string; src: string; ratio: number };

/** Where photos lie next to the box: left %, top %, turn. None above it. */
const SPOTS = [
  [2, 32, -9],
  [80, 24, 7],
  [15, 6, 5],
  [69, 2, -6],
  [12, 62, 8],
  [73, 60, -8],
  [87, 48, 11],
  [0, 2, -13],
] as const;

/** Your photos, and a box to put them in. */
export function PackingBox({
  state,
  photos,
}: {
  state: BoxState;
  photos: BoxPhoto[];
}) {
  const stage = useRef<HTMLDivElement>(null);
  const before = useRef(state);
  const out = state === "open" || state === "tipped";

  useLayoutEffect(() => {
    const was = before.current;
    before.current = state;
    const root = stage.current;
    const wasOut = was === "open" || was === "tipped";
    if (!root || wasOut === out || still()) return;
    const prints = [
      ...root.querySelectorAll<HTMLElement>("[data-loose-print]"),
    ];
    const box = root.querySelector("[data-box]")?.getBoundingClientRect();
    if (!box) return;
    const spots = prints.map((print) => print.getBoundingClientRect());
    prints.forEach((print, i) => {
      const spot = spots[i];
      const dx = box.x + box.width / 2 - spot.x - spot.width / 2;
      const dy = box.y + box.height * 0.3 - spot.y - spot.height / 2;
      const way = i % 2 ? 1 : -1;
      // Thrown in from the side: low over the edge, and in. Or the same thing backwards.
      print.animate(
        [
          { translate: "0 0", scale: 1, rotate: "0deg", opacity: 1 },
          {
            translate: `${dx * 0.75}px ${dy - 64}px`,
            scale: 0.8,
            rotate: `${way * 25}deg`,
            opacity: 1,
            offset: 0.55,
            easing: "ease-in",
          },
          {
            translate: `${dx}px ${dy + 70}px`,
            scale: 0.4,
            rotate: `${way * 60}deg`,
            opacity: 1,
          },
        ],
        {
          duration: 520,
          delay: i * 75,
          easing: "cubic-bezier(0.3, 0.7, 0.5, 1)",
          direction: out ? "reverse" : "normal",
          fill: "both",
        },
      ).onfinish = (event) => (event.currentTarget as Animation).cancel();
      // It has landed: the box feels it.
      if (!out) {
        root
          .querySelector("[data-box]")
          ?.animate(
            [
              { translate: "0 0" },
              { translate: "0 5px", offset: 0.3 },
              { translate: "0 0" },
            ],
            { duration: 160, delay: i * 75 + 500 },
          );
      }
    });
  }, [state, out]);

  return (
    <div
      ref={stage}
      aria-hidden="true"
      className="relative mx-auto h-72 w-full max-w-3xl sm:h-80"
    >
      <div
        data-box
        data-state={state}
        className="box absolute bottom-0 left-1/2 -ml-24 h-40 w-48 sm:-ml-28 sm:h-[11.7rem] sm:w-56"
      >
        <BoxBack />
      </div>
      {photos.slice(0, SPOTS.length).map((photo, i) => (
        <img
          key={photo.id}
          data-loose-print
          src={photo.src}
          alt=""
          className={`loose-stuff absolute h-20 rounded-md object-cover sm:h-28 ${out ? "" : "opacity-0"} ${i > 5 ? "max-sm:hidden" : ""}`}
          style={{
            aspectRatio: Math.min(1.5, Math.max(0.7, photo.ratio)),
            left: `min(${SPOTS[i][0]}%, 100% - 5rem)`,
            top: `${SPOTS[i][1]}%`,
            ["--turn" as string]: `${SPOTS[i][2]}deg`,
          }}
        />
      ))}
      {/* Still going: they keep flying in, left and right. */}
      {state === "packing"
        ? photos.slice(0, 4).map((photo, i, all) => (
            <img
              key={photo.id}
              src={photo.src}
              alt=""
              className="box-drop absolute bottom-28 left-1/2 -ml-8 size-16 rounded-md object-cover"
              style={{
                animationDuration: `${all.length * 0.7}s`,
                animationDelay: `${0.9 + i * 0.7}s`,
                ["--side" as string]: i % 2 ? 1 : -1,
              }}
            />
          ))
        : null}
      <div
        data-state={state}
        className="box pointer-events-none absolute bottom-0 left-1/2 -ml-24 h-40 w-48 sm:-ml-28 sm:h-[11.7rem] sm:w-56"
      >
        <BoxFront />
      </div>
    </div>
  );
}

const PEN = {
  fill: "var(--color-raised)",
  stroke: "currentColor",
  strokeWidth: 5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

function BoxBack() {
  return (
    <svg
      viewBox="0 0 240 200"
      aria-hidden="true"
      className="size-full overflow-visible text-ink"
      {...PEN}
    >
      <path className="box-flap-back" d="M47 62l-7-31 158-2-6 32z" />
      <path d="M24 86l24-25 143-1 26 26z" fill="var(--color-outline)" />
    </svg>
  );
}

function BoxFront() {
  return (
    <svg
      viewBox="0 0 240 200"
      aria-hidden="true"
      className="size-full overflow-visible text-ink"
      {...PEN}
    >
      <path className="box-flap-left" d="M24 86L-9 74l25-24 32 11z" />
      <path className="box-flap-right" d="M217 86l32-14-24-23-34 11z" />
      <path className="box-lid-left" d="M24 86l24-25 72-1v26z" />
      <path className="box-lid-right" d="M217 86l-26-26-71 0v26z" />
      <path d="M24 86c64 2 130-1 193 0-4 37-7 73-10 109-57 2-116 2-173 1-4-37-7-73-10-110z" />
      <path className="box-tape" d="M120 62v52" strokeWidth="14" />
      <text
        x="120"
        y="156"
        textAnchor="middle"
        transform="rotate(-4 120 150)"
        className="lettering"
        fill="currentColor"
        stroke="none"
        fontSize="30"
      >
        my data
      </text>
    </svg>
  );
}
