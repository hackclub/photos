"use client";

import { useLayoutEffect, useRef } from "react";
import { still } from "@/components/motion/flights";
import type { MediaItem } from "@/lib/media-types";

/** The last few photos you picked, in a pile. Each one flies in from the wall. */
export function PickedStack({
  items,
  order,
  getThumb,
}: {
  items: MediaItem[];
  /** Selected ids, oldest pick first. */
  order: ReadonlySet<string>;
  getThumb: (id: string) => HTMLElement | null;
}) {
  const byId = new Map(items.map((item) => [item.id, item]));
  const top = [...order].slice(-3).flatMap((id) => byId.get(id) ?? []);
  return (
    <span aria-hidden="true" className="relative mr-2 block size-11 shrink-0">
      {top.map((item, index) => (
        <Picked
          key={item.id}
          item={item}
          turn={(index - top.length + 1) * -11}
          getThumb={getThumb}
        />
      ))}
    </span>
  );
}

function Picked({
  item,
  turn,
  getThumb,
}: {
  item: MediaItem;
  turn: number;
  getThumb: (id: string) => HTMLElement | null;
}) {
  const ref = useRef<HTMLImageElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when picked
  useLayoutEffect(() => {
    const from = getThumb(item.id)?.getBoundingClientRect();
    const node = ref.current;
    if (!node || !from || still()) return;
    const to = node.getBoundingClientRect();
    node.animate(
      [
        {
          translate: `${from.x + from.width / 2 - to.x - to.width / 2}px ${from.y + from.height / 2 - to.y - to.height / 2}px`,
          scale: from.height / to.height,
        },
        { translate: "0 0", scale: 1 },
      ],
      { duration: 380, easing: "cubic-bezier(0.3, 1.15, 0.4, 1)" },
    );
  }, []);
  return (
    // biome-ignore lint/performance/noImgElement: already loaded by the wall
    <img
      ref={ref}
      src={item.thumbnailUrl ?? undefined}
      alt=""
      className="absolute inset-0 size-full rounded-md object-cover shadow-[0_1px_5px_rgb(0_0_0/0.6)] transition-[rotate] duration-300 ease-spring"
      style={{ rotate: `${turn}deg` }}
    />
  );
}
