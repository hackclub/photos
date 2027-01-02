"use client";

import { IconCheck, IconFolder, IconLock } from "@tabler/icons-react";
import { memo, type ReactNode, useEffect, useRef, useState } from "react";
import { useConstrainedImages } from "@/components/layout/image-budget";
import { IntentLink } from "@/components/layout/intent-link";
import { quirk } from "@/components/motion/flights";
import { plain } from "@/components/motion/jiggle";
import { useFlights, useTable } from "@/components/motion/use-flights";
import {
  behindBanner,
  cut,
  fanned,
  HAND,
  place,
} from "@/features/albums/lib/pile";
import {
  useDrawnWhenClose,
  useNear,
  useRested,
} from "@/features/albums/lib/use-near";
import type {
  AlbumCard,
  AlbumPreview,
  FolderCard,
} from "@/features/albums/queries";
import { Photo } from "@/features/gallery/components/photo";

/**
 * An album or folder is a pile of its photos. Point at it and the pile fans out
 * like a hand of cards; the one under the cursor comes to the front.
 */
const AlbumPocket = memo(function AlbumPocket({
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

/** The first screen of piles; the rest are made when you get near them. */
const EARLY = 12;
const FIRST = 6;

const monthYear = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** Where and when it was. */
export const placeAndMonth = ({ location, eventDate }: AlbumCard) =>
  [location, eventDate && monthYear.format(new Date(eventDate))]
    .filter(Boolean)
    .join(", ") || "No date";

/** For a PocketGrid. `at` is how many come before it on the page. */
export function AlbumPile({
  album,
  at = EARLY,
}: {
  album: AlbumCard;
  at?: number;
}) {
  return (
    <li>
      <AlbumPocket
        href={`/events/${album.slug}`}
        name={album.name}
        meta={placeAndMonth(album)}
        previews={album.previews}
        locked={album.visibility !== "public"}
        joined={album.isMember}
        early={at < EARLY}
        first={at < FIRST}
      />
    </li>
  );
}

export function FolderPile({
  folder,
  at = EARLY,
}: {
  folder: FolderCard;
  at?: number;
}) {
  const { albumCount } = folder;
  return (
    <li>
      <AlbumPocket
        folder
        href={`/series/${folder.slug}`}
        name={folder.name}
        meta={`${albumCount} ${albumCount === 1 ? "album" : "albums"}`}
        previews={folder.previews}
        early={at < EARLY}
        first={at < FIRST}
      />
    </li>
  );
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
