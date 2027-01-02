"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useConstrainedImages } from "@/components/layout/image-budget";
import { useStill } from "@/components/motion/use-jiggle";
import { Spinner } from "@/components/ui/spinner";
import {
  approach,
  inHand,
  inStack,
  slidesAround,
  TOP,
} from "@/features/lightbox/lib/geometry";
import type { Hand } from "@/features/lightbox/lib/use-gestures";
import type { MediaItem } from "@/lib/media-types";
import { Clip } from "./clip";

/** Letting go of a photo: it drops back and settles. */
const DROP = "cubic-bezier(0.22, 1.3, 0.36, 1)";
const RETRIES = 3;

/** Big versions that have been decoded: these show up at once. */
const decoded = new Set<string>();

/** Runs to the photo you're at. One animation, however fast you go. */
function useRail(index: number, id: string, still: boolean) {
  const [position, setPosition] = useState(index);
  const actual = useRef(index);
  const before = useRef(id);
  useLayoutEffect(() => {
    const went = before.current !== id;
    before.current = id;
    // Photos that come in above this one must not move it.
    if (!went || still) {
      actual.current = index;
      setPosition(index);
      return;
    }
    let last = performance.now();
    const step = (time: number) => {
      actual.current = approach(actual.current, index, time - last);
      last = time;
      setPosition(actual.current);
      if (actual.current !== index) frame = requestAnimationFrame(step);
    };
    let frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [index, id, still]);
  return position;
}

/** The photos themselves. While they move, only this is drawn again. */
export function Slides({
  items,
  index,
  alone,
  hand,
  settleMs,
  width,
  height,
  attachZoom,
}: {
  items: MediaItem[];
  index: number;
  /** Without its neighbours. */
  alone: boolean;
  hand: Hand;
  /** Above 0 while it's going back to its place. */
  settleMs: number;
  width: number;
  height: number;
  /** Zooming happens on the element itself, without drawing any of this. */
  attachZoom: (node: HTMLElement | null) => void;
}) {
  const still = useStill();
  const constrained = useConstrainedImages();
  const position = useRail(index, items[index].id, still);
  const shown = alone ? [index] : slidesAround(position, index, items.length);
  return shown.map((at) => {
    const active = at === index;
    const away = at - position;
    const place = still
      ? { x: away * width + hand.slide, y: 0, turn: 0, size: 1, on: 1 }
      : inStack(away + hand.slide / width, width);
    const held = active ? hand : { x: 0, y: 0, turn: 0 };
    return (
      <div
        key={items[at].id}
        className="absolute left-0 flex items-center justify-center will-change-transform"
        style={{
          top: TOP,
          width,
          height,
          zIndex: items.length - at,
          opacity: place.on,
          transform: `translate3d(${held.x + place.x}px, ${held.y + place.y}px, 0) rotate(${held.turn + place.turn}deg) scale(${inHand(held.x, held.y) * place.size})`,
          transition: settleMs
            ? `transform ${settleMs}ms ${DROP}, opacity ${settleMs}ms`
            : "none",
        }}
      >
        {items[at].mimeType.startsWith("video/") ? (
          <Video item={items[at]} active={active} />
        ) : (
          <Picture
            item={items[at]}
            load={constrained ? active : Math.abs(at - index) <= 1}
            constrained={constrained}
            attach={active ? attachZoom : undefined}
          />
        )}
      </div>
    );
  });
}

function Video({ item, active }: { item: MediaItem; active: boolean }) {
  const poster = item.thumbnailUrl ?? undefined;
  return active ? (
    <Clip
      src={`/media/${item.id}`}
      poster={poster}
      className="max-h-full max-w-full"
      data-no-gesture
    />
  ) : (
    <img
      src={poster}
      alt=""
      className="max-h-full max-w-full object-contain"
      draggable={false}
    />
  );
}

/** Soft colours first, then the photo from the wall, then the big one. */
function Picture({
  item,
  load,
  constrained,
  attach,
}: {
  item: MediaItem;
  /** Get the big one. */
  load: boolean;
  constrained: boolean;
  attach?: (node: HTMLElement | null) => void;
}) {
  const { displayUrl, thumbnailUrl, thumbnailLargeUrl, blurDataURL } = item;
  const [tries, setTries] = useState(0);
  const [ready, setReady] = useState(
    () => displayUrl !== null && decoded.has(displayUrl),
  );
  const src = displayUrl && (tries ? `${displayUrl}&r=${tries}` : displayUrl);

  useEffect(() => {
    if (!displayUrl || !src || !load || ready) return;
    let gone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const image = new Image();
    image.src = src;
    image.decode().then(
      () => {
        decoded.add(displayUrl);
        if (!gone) setReady(true);
      },
      () => {
        if (gone || tries >= RETRIES) return;
        timer = setTimeout(() => setTries(tries + 1), 500 * (tries + 1));
      },
    );
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [displayUrl, src, load, ready, tries]);

  const fill = "absolute inset-0 size-full object-contain";
  return (
    <div ref={attach} className="relative size-full">
      {!ready && blurDataURL ? (
        <img
          src={blurDataURL}
          alt=""
          className={`${fill} pointer-events-none blur-md`}
        />
      ) : null}
      {!ready && !thumbnailUrl && !blurDataURL ? (
        <div className="absolute inset-0 flex items-center justify-center">
          <Spinner size="xl" />
        </div>
      ) : null}
      {thumbnailUrl ? (
        <img
          src={(!constrained && thumbnailLargeUrl) || thumbnailUrl}
          alt=""
          draggable={false}
          className={fill}
        />
      ) : null}
      {src && ready ? (
        <img
          src={src}
          alt={item.caption || item.filename}
          draggable={false}
          className={fill}
        />
      ) : null}
    </div>
  );
}
