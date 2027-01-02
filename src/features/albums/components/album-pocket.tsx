"use client";

import { IconCheck, IconFolder, IconLock } from "@tabler/icons-react";
import {
  memo,
  type ReactNode,
  type RefObject,
  startTransition,
  useEffect,
  useRef,
  useState,
} from "react";
import { useConstrainedImages } from "@/components/layout/image-budget-provider";
import { IntentLink } from "@/components/layout/intent-link";
import { quirk } from "@/components/motion/flights";
import { plain } from "@/components/motion/jiggle";
import { useFlights, useTable } from "@/components/motion/use-flights";
import type { AlbumPreview } from "@/features/albums/queries";
import { Photo } from "@/features/gallery/components/photo";

/** Most prints a pile shows when it's fanned out. */
const HAND = 5;

/**
 * An album or folder is a pile of its photos. Point at it and the pile fans out
 * like a hand of cards; the one under the cursor comes to the front.
 */
export const AlbumPocket = memo(function AlbumPocket({
  href,
  name,
  meta,
  previews,
  locked,
  joined,
  folder,
  early = false,
  first = false,
}: {
  href: string;
  name: string;
  meta: string;
  previews: AlbumPreview[];
  locked?: boolean;
  joined?: boolean;
  folder?: boolean;
  /** One of the first on the page: there from the start. */
  early?: boolean;
  /** On screen when the page opens. */
  first?: boolean;
}) {
  const cards = previews.slice(0, HAND);
  const cover = cards[0];
  /** Banners aren't photos: they stay in front, whatever the pile does. */
  const banner = Boolean(cover && !cover.id);
  /** The card in front, or null while the pile is just lying there. */
  const [front, setFront] = useState<number | null>(null);
  /** The other photos load once someone starts looking. */
  const [looked, setLooked] = useState(false);
  /** How many real photos show before that. */
  const peeking = useConstrainedImages() ? 1 : 3;
  /** The pile is only made once it's nearly on screen. */
  const pile = useRef<HTMLDivElement>(null);
  const near = useNear(pile, early);
  useDrawnWhenClose(pile);
  /** Its page loads ahead of time, but not while you're scrolling. */
  const calm = useRested(near);
  const shown = !near
    ? []
    : looked
      ? cards
      : cards.slice(0, Math.max(1, peeking));
  /** The whole hand is in the page, so it can fan out. */
  const [dealt, setDealt] = useState(false);
  useEffect(() => {
    if (!looked) return;
    const id = requestAnimationFrame(() => setDealt(true));
    return () => cancelAnimationFrame(id);
  }, [looked]);
  const up = dealt ? front : null;
  const luck = quirk(href);
  const side = luck < 0 ? -1 : 1;
  return (
    <IntentLink
      href={href}
      prefetch={calm ? undefined : false}
      data-arrive={href}
      className="group block"
    >
      <div
        ref={pile}
        data-lean
        data-fanned={up !== null || undefined}
        // A banner has no id, but photos still need to find the pile.
        data-fly={cover ? `photo:${cover.id ?? href}` : undefined}
        onPointerMove={(event) => {
          if (event.pointerType !== "mouse" || cards.length < 2 || plain())
            return;
          const box = event.currentTarget.getBoundingClientRect();
          const at = (event.clientX - box.left) / box.width;
          setLooked(true);
          setFront(
            Math.min(
              cards.length - 1,
              Math.max(0, Math.floor(at * cards.length)),
            ),
          );
        }}
        onPointerLeave={() => setFront(null)}
        className="print-tile relative aspect-[4/3]"
      >
        <div className="print relative size-full">
          {cover ? (
            shown
              .map((card, index) => (
                <div
                  key={card.src}
                  data-under={(up === null && index > 0) || undefined}
                  className="pile-card absolute overflow-hidden rounded-lg bg-surface"
                  style={{
                    ...cut(card),
                    ...(up === null
                      ? {
                          transform:
                            index === 0
                              ? undefined
                              : index % 2
                                ? place(
                                    card,
                                    side * 2,
                                    -2,
                                    side * (4.5 + Math.abs(luck) * 2),
                                    0.96,
                                  )
                                : place(
                                    card,
                                    side * -2.5,
                                    1,
                                    side * -(2.5 + Math.abs(luck) * 1.5),
                                    0.97,
                                  ),
                          zIndex: HAND - index,
                          // Two peek out from under the cover, the rest hide.
                          opacity: index > 2 ? 0 : 1,
                        }
                      : banner
                        ? behindBanner(card, index, up, cards.length)
                        : fanned(card, index, up, cards.length)),
                  }}
                >
                  <Photo
                    src={card.src}
                    alt=""
                    eager={looked || (first && index === 0)}
                    blurDataURL={index ? null : card.blurDataURL}
                    className="size-full"
                  />
                </div>
              ))
              // The cover comes last, so it's the image a flight copies.
              .reverse()
          ) : (
            <p className="flex size-full items-center justify-center rounded-lg bg-surface text-[13px] text-ink-3">
              No photos yet
            </p>
          )}
        </div>
      </div>
      <p className="lettering bouncy mt-2 flex text-[17px] leading-snug text-ink">
        <span data-fly={`name:${href}`} className="min-w-0 truncate">
          {name}
        </span>
      </p>
      <p className="flex items-center gap-1.5 text-[13px] text-ink-2">
        {folder ? (
          <IconFolder size={15} stroke={2} aria-label="Folder" />
        ) : null}
        {locked ? (
          <IconLock size={14} stroke={2.25} aria-label="Not public" />
        ) : null}
        <span className="min-w-0 truncate">{meta}</span>
        {joined ? (
          <IconCheck
            size={15}
            stroke={2.5}
            aria-label="Joined"
            className="ml-auto shrink-0"
          />
        ) : null}
      </p>
    </IntentLink>
  );
});

const waiting = new WeakMap<Element, () => void>();
let watcher: IntersectionObserver | null = null;
let drawer: IntersectionObserver | null = null;

/** True from when the element first comes within a screen or so of view. */
function useNear(ref: RefObject<Element | null>, early: boolean) {
  const [near, setNear] = useState(early);
  useEffect(() => {
    const node = ref.current;
    if (near || !node) return;
    // One observer for every pile on the page.
    watcher ??= new IntersectionObserver(
      (entries) => {
        startTransition(() => {
          for (const entry of entries) {
            if (entry.isIntersecting) waiting.get(entry.target)?.();
          }
        });
      },
      { rootMargin: "900px 0px" },
    );
    waiting.set(node, () => setNear(true));
    watcher.observe(node);
    return () => {
      waiting.delete(node);
      watcher?.unobserve(node);
    };
  }, [near, ref]);
  return near;
}

/** Marks piles that are well off screen, so the browser can skip drawing them. */
function useDrawnWhenClose(ref: RefObject<Element | null>) {
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    drawer ??= new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          entry.target
            .closest("li")
            ?.toggleAttribute("data-far", !entry.isIntersecting);
        }
      },
      { rootMargin: "300px 0px" },
    );
    drawer.observe(node);
    return () => drawer?.unobserve(node);
  }, [ref]);
}

const restless = new Set<() => void>();
let resting: ReturnType<typeof setTimeout> | undefined;
function rested() {
  clearTimeout(resting);
  resting = setTimeout(() => {
    startTransition(() => {
      for (const tell of restless) tell();
    });
    restless.clear();
  }, 220);
}

/** True once the page has stopped scrolling with this pile near. */
function useRested(near: boolean) {
  const [calm, setCalm] = useState(false);
  useEffect(() => {
    if (!near || calm) return;
    const tell = () => setCalm(true);
    if (restless.size === 0)
      window.addEventListener("scroll", rested, { passive: true });
    restless.add(tell);
    rested();
    return () => {
      restless.delete(tell);
      if (restless.size === 0) window.removeEventListener("scroll", rested);
    };
  }, [near, calm]);
  return calm;
}

/** How much of the pile's 4:3 spot a print covers, uncropped. */
function sizeOf({ ratio }: AlbumPreview) {
  // Banners aren't photos, so they fill it.
  const shape = Math.min(2.4, Math.max(0.42, ratio ?? 4 / 3)) / (4 / 3);
  return { w: Math.min(1, shape), h: Math.min(1, 1 / shape) };
}
/** In the middle, standing on the bottom. */
function cut(card: AlbumPreview) {
  const { w, h } = sizeOf(card);
  return {
    left: `${50 - w * 50}%`,
    top: `${100 - h * 100}%`,
    width: `${w * 100}%`,
    height: `${h * 100}%`,
  };
}
/** Moves a print by parts of the pile, whatever shape the print is. */
function place(
  card: AlbumPreview,
  x: number,
  y: number,
  turn: number,
  size: number,
) {
  const { w, h } = sizeOf(card);
  return `translate(${x / w}%, ${y / h}%) rotate(${turn}deg) scale(${size})`;
}

/** The banner drops to its own wide shape and photos fan up from behind it. */
function behindBanner(
  card: AlbumPreview,
  index: number,
  front: number,
  count: number,
) {
  if (index === 0) return { top: "50%", height: "50%", zIndex: HAND * 3 };
  const slot = index - 1 - (count - 2) / 2;
  // The banner has no turn of its own: the whole width belongs to the photos.
  const at = Math.min(count - 2, Math.floor((front / count) * (count - 1)));
  const up = index - 1 === at;
  return {
    transform: place(
      card,
      slot * 21,
      up ? -30 : slot * slot * 1.5 - 19,
      slot * (up ? 2 : 7),
      up ? 0.78 : 0.62,
    ),
    zIndex: HAND * 2 - Math.abs(index - 1 - at),
  };
}

function fanned(
  card: AlbumPreview,
  index: number,
  front: number,
  count: number,
) {
  const slot = index - (count - 1) / 2;
  const up = index === front;
  return {
    transform: place(
      card,
      slot * 19,
      up ? -13 : slot * slot * 1.6 - 4,
      slot * (up ? 2 : 6.5),
      up ? 0.94 : 0.78,
    ),
    zIndex: HAND * 2 - Math.abs(index - front),
  };
}

export function PocketGrid({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLUListElement>(null);
  useFlights(ref);
  useTable(ref, 0);
  return (
    <ul
      ref={ref}
      className="pockets relative grid grid-cols-[repeat(auto-fill,minmax(min(44%,230px),1fr))] gap-x-2.5 gap-y-5 px-3 sm:gap-x-3.5 sm:gap-y-6 sm:px-5"
    >
      {children}
    </ul>
  );
}
