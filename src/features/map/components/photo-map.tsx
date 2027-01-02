"use client";

import { IconX } from "@tabler/icons-react";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { IconButton } from "@/components/ui/button";
import { notify } from "@/components/ui/notify";
import { Segmented } from "@/components/ui/segmented";
import { Lightbox } from "@/features/lightbox/components/lightbox";
import {
  createPhotoMap,
  type Mode,
  type Start,
} from "@/features/map/lib/photo-map";
import { topPrint } from "@/features/map/lib/pins";
import type { MapAlbum, MapPoints } from "@/features/map/queries";
import type { MediaItem } from "@/lib/media-types";
import { query } from "@/lib/query";
import "maplibre-gl/dist/maplibre-gl.css";

/** How many photos to get ready at a time once you open one. */
const BATCH = 24;

/** The photos you're flicking through on the map, and the ones after them. */
function useQueue() {
  const [queue, setQueue] = useState<string[]>([]);
  const [items, setItems] = useState<MediaItem[]>([]);
  const busy = useRef(false);
  const load = async (ids: string[]) => {
    if (busy.current || ids.length === 0) return null;
    busy.current = true;
    const found = await query("photos", ids.slice(0, BATCH)).catch(() => null);
    busy.current = false;
    return found;
  };
  return {
    items,
    setItems,
    start: async (ids: string[]) => {
      const found = await load(ids);
      if (!found?.length) return null;
      setQueue(ids.slice(BATCH));
      setItems(found);
      return found[0].id;
    },
    more: async () => {
      const found = await load(queue);
      if (!found) return;
      setQueue(queue.slice(BATCH));
      setItems((now) => [...now, ...found]);
    },
  };
}

export function PhotoMap({
  points,
  start,
}: {
  points: MapPoints;
  start: Start;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<ReturnType<typeof createPhotoMap> | null>(null);
  const [mode, setMode] = useState<Mode>("photos");
  const [album, setAlbum] = useState<MapAlbum | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [origin, setOrigin] = useState<DOMRect | null>(null);
  const queue = useQueue();

  /** Opens a photo right out of the pin you pressed. */
  const look = async (ids: string[], pin: HTMLElement | null) => {
    setAlbum(null);
    pin?.setAttribute("data-busy", "");
    const first = await queue.start(ids);
    pin?.removeAttribute("data-busy");
    if (!first) return notify("Couldn't open that one.");
    setOrigin(
      pin?.isConnected
        ? (topPrint(pin)?.getBoundingClientRect() ?? null)
        : null,
    );
    setOpenId(first);
  };
  const latest = useRef(look);
  useLayoutEffect(() => {
    latest.current = look;
  });

  // Only one map, for as long as this is on screen: making one is expensive.
  const [made] = useState({ points, start });
  useEffect(() => {
    if (!container.current) return;
    const created = createPhotoMap(container.current, made.points, made.start, {
      photos: (ids, pin) => void latest.current(ids, pin),
      album: setAlbum,
      nothing: () => setAlbum(null),
    });
    map.current = created;
    setMode(created.mode);
    return () => {
      map.current = null;
      created.remove();
    };
  }, [made]);
  // Before the pins are gone from the page.
  useLayoutEffect(() => () => map.current?.leave(), []);

  useEffect(() => {
    if (!openId) return;
    const timer = setTimeout(() => map.current?.follow(openId), 180);
    return () => clearTimeout(timer);
  }, [openId]);

  return (
    <div className="relative z-0 size-full">
      <div ref={container} className="size-full bg-canvas" />
      <div className="absolute left-3 top-3 z-10 sm:left-4">
        <Segmented
          value={mode}
          onChange={(next) => {
            setAlbum(null);
            setMode(next);
            map.current?.show(next);
          }}
          options={[
            { value: "photos", label: "Photos" },
            { value: "albums", label: "Albums" },
          ]}
        />
      </div>
      {album ? (
        <AlbumCard
          key={album.id}
          album={album}
          onClose={() => setAlbum(null)}
        />
      ) : null}
      {openId ? (
        <Lightbox
          items={queue.items}
          currentId={openId}
          origin={origin}
          getThumb={(id) => map.current?.printOf(id) ?? null}
          onChange={setOpenId}
          onClose={() => {
            setOpenId(null);
            setOrigin(null);
          }}
          onNearEnd={queue.more}
          onDeleted={(id) => {
            queue.setItems((now) => now.filter((item) => item.id !== id));
            map.current?.forget(id);
          }}
          onPatched={(id, changes) =>
            queue.setItems((now) =>
              now.map((item) =>
                item.id === id ? { ...item, ...changes } : item,
              ),
            )
          }
        />
      ) : null}
    </div>
  );
}

function AlbumCard({
  album,
  onClose,
}: {
  album: MapAlbum;
  onClose: () => void;
}) {
  const { name, slug, photoCount, city, country, photos } = album;
  return (
    <div className="album-card absolute inset-x-3 bottom-3 z-10 mx-auto max-w-md rounded-[24px] bg-surface p-3 shadow-2xl sm:bottom-8">
      <div className="flex items-start gap-2 pb-3 pl-2">
        <div className="min-w-0 flex-1 pt-1">
          <h2 className="lettering truncate text-2xl leading-tight">{name}</h2>
          <p className="truncate text-sm text-ink-2">
            {[
              `${photoCount} ${photoCount === 1 ? "photo" : "photos"}`,
              city,
              country,
            ]
              .filter(Boolean)
              .join(", ")}
          </p>
        </div>
        <IconButton label="Close" onClick={onClose}>
          <IconX size={20} stroke={2.75} />
        </IconButton>
      </div>
      <Link prefetch={false} href={`/events/${slug}`} className="group block">
        <span className="grid grid-cols-4 gap-1 overflow-hidden rounded-xl">
          {photos.slice(0, 4).map((photo) => (
            <img
              key={photo.id}
              src={photo.src}
              alt=""
              className="aspect-square w-full bg-raised object-cover"
            />
          ))}
        </span>
        <span className="mt-2 flex h-11 items-center justify-center rounded-full bg-ink text-[15px] font-semibold text-outline group-hover:bg-white">
          Open album
        </span>
      </Link>
    </div>
  );
}
