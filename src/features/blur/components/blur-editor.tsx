"use client";

import { IconArrowBackUp, IconTrash, IconX } from "@tabler/icons-react";
import {
  type CSSProperties,
  type PointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { still } from "@/components/motion/flights";
import { Button, IconButton } from "@/components/ui/kit";
import { cn } from "@/lib/cn";
import type { MediaItem } from "@/lib/media-types";
import type { BlurDrafts, BlurRect, BlurSpot } from "@/features/blur/drafts";

type Point = { x: number; y: number };
type Zoom = { s: number; x: number; y: number };
const WHOLE: Zoom = { s: 1, x: 0, y: 0 };
const FLY = "cubic-bezier(0.22, 1.12, 0.36, 1)";
const CORNERS = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
] as const;
/** How many photos the strip has on it at once. */
const STRIP = 40;

const clamp = (value: number, low = 0, high = 1) =>
  Math.min(high, Math.max(low, value));
const shape = (item: MediaItem) =>
  item.width && item.height ? item.width / item.height : 1.5;

/** The spot between two points. */
const between = (a: Point, b: Point): BlurRect => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  width: Math.abs(a.x - b.x),
  height: Math.abs(a.y - b.y),
});

/** A window onto the soft copy of the photo, lined up with the photo. */
const windowOnto = (r: BlurRect): CSSProperties => ({
  left: `${r.x * 100}%`,
  top: `${r.y * 100}%`,
  width: `${r.width * 100}%`,
  height: `${r.height * 100}%`,
  backgroundSize: `${100 / r.width}% ${100 / r.height}%`,
  backgroundPosition: `${r.width < 1 ? (r.x / (1 - r.width)) * 100 : 0}% ${
    r.height < 1 ? (r.y / (1 - r.height)) * 100 : 0
  }%`,
});

/**
 * The whole photo as soft as the real blur makes it. The server boils a spot
 * down to blocks of 64 pixels and smooths them, so a tiny copy stretched back
 * out looks the same, and costs nothing to move around.
 */
async function soften(item: MediaItem) {
  if (!item.thumbnailUrl) return null;
  const url = new URL(item.thumbnailUrl, location.href);
  if (url.origin === location.origin) url.searchParams.set("direct", "1");
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = url.href;
  await img.decode();
  const across = Math.round(
    clamp((item.width ?? img.naturalWidth) / 110, 5, 60),
  );
  const down = Math.max(3, Math.round(across / shape(item)));
  const draw = (from: CanvasImageSource, w: number, h: number) => {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(from, 0, 0, w, h);
    }
    return canvas;
  };
  return draw(draw(img, across, down), across * 6, down * 6).toDataURL(
    "image/png",
  );
}

/**
 * Tap a face and it's blurred. Every photo of the album is on the strip below,
 * and what you did to each one stays until you send them all.
 */
export default function BlurEditor({
  items,
  startId,
  drafts: before,
  inPlace = false,
  onClose,
  onSend,
}: {
  items: MediaItem[];
  startId: string;
  drafts: BlurDrafts;
  /** The photo is open already, so it has nowhere to fly from. */
  inPlace?: boolean;
  onClose: (drafts: BlurDrafts) => void;
  onSend: (drafts: BlurDrafts) => void;
}) {
  const [currentId, setCurrentId] = useState(startId);
  const [drafts, setDrafts] = useState(before);
  const [picked, setPicked] = useState<number | null>(null);
  const [past, setPast] = useState<BlurSpot[][]>([]);
  const [zoom, setZoom] = useState(WHOLE);
  const [soft, setSoft] = useState<{ id: string; src: string } | null>(null);

  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const photo = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const leaving = useRef(false);
  const lastKey = useRef(0);
  const fingers = useRef(new Map<number, Point>());
  const pinch = useRef<{ gap: number; mid: Point; zoom: Zoom } | null>(null);
  const act = useRef<
    | {
        kind: "draw" | "size";
        key: number | null;
        /** The corner that stays put. */
        anchor: Point;
        from: Point;
        box: DOMRect;
        spots: BlurSpot[];
      }
    | {
        kind: "move";
        key: number;
        from: Point;
        box: DOMRect;
        spots: BlurSpot[];
        moved: boolean;
      }
    | null
  >(null);

  const index = Math.max(
    0,
    items.findIndex((item) => item.id === currentId),
  );
  const item = items[index];
  const spots = drafts[item.id]?.spots ?? [];
  const count = Object.keys(drafts).length;
  const first = Math.max(0, Math.floor(index / STRIP) * STRIP - STRIP);
  const onStrip = items.slice(first, first + STRIP * 3);

  const put = (next: BlurSpot[]) =>
    setDrafts((all) => {
      const { [item.id]: _, ...rest } = all;
      return next.length > 0
        ? { ...rest, [item.id]: { media: item, spots: next } }
        : rest;
    });
  const remember = (was: BlurSpot[]) =>
    setPast((all) => [...all.slice(-40), was]);

  const go = (id: string | undefined) => {
    if (!id || id === currentId) return;
    act.current = null;
    setCurrentId(id);
    setPicked(null);
    setPast([]);
    setZoom(WHOLE);
  };
  const remove = () => {
    if (picked === null) return;
    remember(spots);
    put(spots.filter((spot) => spot.key !== picked));
    setPicked(null);
  };
  const undo = () => {
    const was = past.at(-1);
    if (!was) return;
    setPast(past.slice(0, -1));
    put(was);
    setPicked(null);
  };

  /** A face-sized spot around a point. */
  const drop = (at: Point, box: DOMRect) => {
    const room = stage.current?.getBoundingClientRect() ?? box;
    const side = clamp(Math.min(room.width, room.height) * 0.17, 60, 130);
    const width = Math.min(1, side / box.width);
    const height = Math.min(1, (side * 1.25) / box.height);
    const key = ++lastKey.current;
    remember(spots);
    put([
      ...spots,
      {
        key,
        width,
        height,
        x: clamp(at.x - width / 2, 0, 1 - width),
        y: clamp(at.y - height / 2, 0, 1 - height),
      },
    ]);
    setPicked(key);
  };

  /** Zooms so that whatever is under `at` stays under it. */
  const zoomTo = (from: Zoom, size: number, at: Point, slide = at) => {
    const box = stage.current?.getBoundingClientRect();
    const print = photo.current;
    if (!box || !print) return;
    const s = clamp(size, 1, 6);
    const mid = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    const along = (axis: "x" | "y", length: number) => {
      const most = ((s - 1) * length) / 2;
      return clamp(
        slide[axis] -
          mid[axis] -
          ((at[axis] - mid[axis] - from[axis]) * s) / from.s,
        -most,
        most,
      );
    };
    setZoom({
      s,
      x: along("x", print.offsetWidth),
      y: along("y", print.offsetHeight),
    });
  };

  const onDown = (event: PointerEvent<HTMLDivElement>) => {
    const box = photo.current?.getBoundingClientRect();
    if (!box || event.button > 0) return;
    const from = { x: event.clientX, y: event.clientY };
    fingers.current.set(event.pointerId, from);
    event.currentTarget.setPointerCapture(event.pointerId);
    if (fingers.current.size === 2) {
      // That first finger was half of a pinch, so take back what it did.
      if (act.current) put(act.current.spots);
      act.current = null;
      const [a, b] = [...fingers.current.values()];
      pinch.current = {
        gap: Math.hypot(a.x - b.x, a.y - b.y),
        mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        zoom,
      };
      return;
    }
    if (fingers.current.size > 2) return;
    const target = event.target as HTMLElement;
    const key = Number(
      target.closest<HTMLElement>("[data-spot]")?.dataset.spot ?? Number.NaN,
    );
    const spot = spots.find((one) => one.key === key);
    const corner = target.closest<HTMLElement>("[data-corner]")?.dataset.corner;
    if (spot && corner) {
      const [right, bottom] = CORNERS[Number(corner)];
      act.current = {
        kind: "size",
        key,
        anchor: {
          x: right ? spot.x : spot.x + spot.width,
          y: bottom ? spot.y : spot.y + spot.height,
        },
        from,
        box,
        spots,
      };
    } else if (spot) {
      setPicked(key);
      act.current = { kind: "move", key, from, box, spots, moved: false };
    } else {
      act.current = {
        kind: "draw",
        key: null,
        anchor: {
          x: clamp((from.x - box.left) / box.width),
          y: clamp((from.y - box.top) / box.height),
        },
        from,
        box,
        spots,
      };
    }
  };

  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!fingers.current.has(event.pointerId)) return;
    const at = { x: event.clientX, y: event.clientY };
    fingers.current.set(event.pointerId, at);
    if (pinch.current) {
      if (fingers.current.size < 2) return;
      const [a, b] = [...fingers.current.values()];
      const was = pinch.current;
      zoomTo(
        was.zoom,
        (was.zoom.s * Math.hypot(a.x - b.x, a.y - b.y)) / was.gap,
        was.mid,
        { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      );
      return;
    }
    const doing = act.current;
    if (!doing) return;
    const far = Math.hypot(at.x - doing.from.x, at.y - doing.from.y) > 6;
    if (doing.kind === "move") {
      if (!doing.moved && !far) return;
      doing.moved = true;
      const dx = (at.x - doing.from.x) / doing.box.width;
      const dy = (at.y - doing.from.y) / doing.box.height;
      put(
        doing.spots.map((spot) =>
          spot.key === doing.key
            ? {
                ...spot,
                x: clamp(spot.x + dx, 0, 1 - spot.width),
                y: clamp(spot.y + dy, 0, 1 - spot.height),
              }
            : spot,
        ),
      );
      return;
    }
    if (doing.key === null) {
      if (!far) return;
      doing.key = ++lastKey.current;
      setPicked(doing.key);
    }
    const key = doing.key;
    const now = between(doing.anchor, {
      x: clamp((at.x - doing.box.left) / doing.box.width),
      y: clamp((at.y - doing.box.top) / doing.box.height),
    });
    // Never so small that you can't grab it again.
    const spot = {
      ...now,
      key,
      width: Math.max(now.width, 10 / doing.box.width),
      height: Math.max(now.height, 10 / doing.box.height),
    };
    spot.x = Math.min(spot.x, 1 - spot.width);
    spot.y = Math.min(spot.y, 1 - spot.height);
    put(
      doing.kind === "size"
        ? doing.spots.map((one) => (one.key === key ? spot : one))
        : [...doing.spots, spot],
    );
  };

  const onUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!fingers.current.delete(event.pointerId)) return;
    if (pinch.current) {
      // Lifting one finger shouldn't start drawing with the other.
      if (fingers.current.size === 0) pinch.current = null;
      return;
    }
    const doing = act.current;
    act.current = null;
    if (!doing) return;
    if (event.type === "pointercancel") {
      put(doing.spots);
      return;
    }
    if (doing.kind === "draw" && doing.key === null) {
      const { left, right, top, bottom } = doing.box;
      const { x, y } = doing.from;
      const on = x >= left && x <= right && y >= top && y <= bottom;
      if (on) drop(doing.anchor, doing.box);
      else setPicked(null);
      return;
    }
    if (doing.kind !== "move" || doing.moved) remember(doing.spots);
  };

  const close = () => {
    if (leaving.current) return;
    leaving.current = true;
    const done = () => onClose(drafts);
    const to = inPlace ? null : tileOf(item.id)?.getBoundingClientRect();
    const print = photo.current;
    if (!to || !print || still() || to.bottom < 0 || to.top > innerHeight) {
      if (still() || !dialog.current) return done();
      dialog.current.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 160,
        fill: "forwards",
      }).onfinish = done;
      return;
    }
    const at = print.getBoundingClientRect();
    back.current?.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 240,
      fill: "forwards",
    });
    for (const bar of dialog.current?.querySelectorAll("[data-bar]") ?? []) {
      bar.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 120,
        fill: "forwards",
      });
    }
    print.animate(
      [
        {},
        {
          transform: `translate(${zoom.x + to.x + to.width / 2 - at.x - at.width / 2}px, ${
            zoom.y + to.y + to.height / 2 - at.y - at.height / 2
          }px) scale(${(zoom.s * to.width) / at.width})`,
        },
      ],
      {
        duration: 280,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: "forwards",
      },
    ).onfinish = done;
  };

  // The browser keeps focus in here and everything behind it out of reach.
  useLayoutEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
    stage.current?.focus({ preventScroll: true });
    const was = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = was;
      node?.close();
    };
  }, []);

  // A photo comes from where you tapped it: the wall, or the strip.
  const opened = useRef(false);
  useLayoutEffect(() => {
    const print = photo.current;
    const thumb = strip.current?.querySelector<HTMLElement>(
      `[data-strip="${currentId}"]`,
    );
    const source = opened.current ? thumb : inPlace ? null : tileOf(currentId);
    const from = source?.getBoundingClientRect();
    if (print && from?.width && !still()) {
      const to = print.getBoundingClientRect();
      print.animate(
        [
          {
            transform: `translate(${from.x + from.width / 2 - to.x - to.width / 2}px, ${
              from.y + from.height / 2 - to.y - to.height / 2
            }px) scale(${from.width / to.width})`,
          },
          { transform: "none" },
        ],
        { duration: opened.current ? 320 : 420, easing: FLY },
      );
    }
    const row = strip.current;
    if (row && thumb) {
      row.scrollTo({
        left: thumb.offsetLeft + thumb.offsetWidth / 2 - row.clientWidth / 2,
        behavior: opened.current && !still() ? "smooth" : "instant",
      });
    }
    opened.current = true;
  }, [currentId, inPlace]);

  useEffect(() => {
    let gone = false;
    soften(item)
      .then((src) => {
        if (src && !gone) setSoft({ id: item.id, src });
      })
      // The tiny copy that came with the page does the job.
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [item]);

  const onKey = (event: globalThis.KeyboardEvent) => {
    // Whatever is open behind this doesn't get to hear it.
    event.stopPropagation();
    const step = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    }[event.key];
    const spot = spots.find((one) => one.key === picked);
    if (event.key === "Escape") {
      event.preventDefault();
      if (spot) setPicked(null);
      else close();
    } else if (event.key === "z" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      undo();
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      remove();
    } else if (event.key === "Enter" && event.target === stage.current) {
      const box = photo.current?.getBoundingClientRect();
      if (box) drop({ x: 0.5, y: 0.5 }, box);
    } else if (step && spot) {
      event.preventDefault();
      const [dx, dy] = step.map((way) => way * 0.01);
      if (!event.repeat) remember(spots);
      put(
        spots.map((one) =>
          one !== spot
            ? one
            : event.shiftKey
              ? {
                  ...one,
                  width: clamp(one.width + dx, 0.01, 1 - one.x),
                  height: clamp(one.height + dy, 0.01, 1 - one.y),
                }
              : {
                  ...one,
                  x: clamp(one.x + dx, 0, 1 - one.width),
                  y: clamp(one.y + dy, 0, 1 - one.height),
                },
        ),
      );
    } else if (step?.[0]) {
      event.preventDefault();
      go(items[index + step[0]]?.id);
    }
  };
  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    const at = { x: event.clientX, y: event.clientY };
    if (event.ctrlKey) {
      const by = Math.exp(-clamp(event.deltaY, -24, 24) * 0.012);
      zoomTo(zoom, zoom.s * by, at);
    } else if (zoom.s > 1) {
      zoomTo(zoom, zoom.s, at, {
        x: at.x - event.deltaX,
        y: at.y - event.deltaY,
      });
    }
  };
  const latest = useRef({ onKey, onWheel });
  useLayoutEffect(() => {
    latest.current = { onKey, onWheel };
  });
  useEffect(() => {
    const key = (event: globalThis.KeyboardEvent) =>
      latest.current.onKey(event);
    const wheel = (event: WheelEvent) => latest.current.onWheel(event);
    const node = stage.current;
    window.addEventListener("keydown", key, true);
    node?.addEventListener("wheel", wheel, { passive: false });
    return () => {
      window.removeEventListener("keydown", key, true);
      node?.removeEventListener("wheel", wheel);
    };
  }, []);

  const softSrc = soft?.id === item.id ? soft.src : item.blurDataURL;

  return (
    <dialog
      ref={dialog}
      aria-label="Blur a photo"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      className="pointer-events-auto fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-transparent p-0 text-ink backdrop:bg-transparent"
    >
      <div ref={back} className="scrim absolute inset-0 bg-canvas" />
      <div className="relative flex h-full flex-col pb-[var(--safe-bottom)] pt-[var(--safe-top)]">
        <div
          data-bar
          className="scrim relative z-10 flex h-16 shrink-0 items-center gap-1 bg-canvas px-3 sm:px-4"
        >
          <IconButton label="Back" onClick={close}>
            <IconX size={22} stroke={2.5} />
          </IconButton>
          <p className="lettering hidden min-w-0 flex-1 truncate pl-2 text-xl sm:block">
            {hint(spots.length)}
          </p>
          <div className="flex flex-1 items-center justify-end gap-1 sm:flex-none">
            <IconButton
              label="Remove this blur"
              onClick={remove}
              disabled={picked === null}
            >
              <IconTrash size={21} stroke={2.25} />
            </IconButton>
            <IconButton
              label="Undo"
              onClick={undo}
              disabled={past.length === 0}
            >
              <IconArrowBackUp size={22} stroke={2.25} />
            </IconButton>
            <Button
              variant="primary"
              className="ml-2"
              disabled={count === 0}
              onClick={() => onSend(drafts)}
            >
              {count > 1 ? `Send ${count} photos` : "Send"}
            </Button>
          </div>
        </div>
        <p
          data-bar
          className="scrim lettering relative z-10 shrink-0 bg-canvas px-4 pb-2 text-center text-lg sm:hidden"
        >
          {hint(spots.length)}
        </p>

        <div
          ref={stage}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: you can place blurs with the keyboard
          tabIndex={0}
          role="application"
          aria-label="The photo. Enter adds a blur, arrow keys move it, shift and arrow keys resize it."
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          className="blur-stage relative min-h-0 flex-1 cursor-crosshair touch-none select-none outline-none [container-type:size]"
        >
          <div className="absolute inset-x-2 inset-y-0 flex items-center justify-center sm:inset-x-6">
            <div
              ref={photo}
              className="relative shrink-0 bg-raised"
              style={
                {
                  aspectRatio: shape(item),
                  width: `min(100%, 100cqh * ${shape(item)})`,
                  transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.s})`,
                  "--soft": softSrc ? `url("${softSrc}")` : undefined,
                  "--unzoom": 1 / zoom.s,
                } as CSSProperties
              }
            >
              <Picture key={item.id} item={item} />
              {spots.map((spot) => (
                <div
                  key={spot.key}
                  data-spot={spot.key}
                  data-picked={spot.key === picked || undefined}
                  className="blur-spot"
                  style={windowOnto(spot)}
                >
                  {spot.key === picked
                    ? CORNERS.map(([right, bottom], corner) => (
                        <span
                          key={`${right}${bottom}`}
                          data-corner={corner}
                          className={cn(
                            "blur-corner",
                            right === bottom
                              ? "cursor-nwse-resize"
                              : "cursor-nesw-resize",
                          )}
                          style={{
                            left: `${right * 100}%`,
                            top: `${bottom * 100}%`,
                          }}
                        />
                      ))
                    : null}
                </div>
              ))}
            </div>
          </div>
        </div>

        {items.length > 1 ? (
          <div
            data-bar
            ref={strip}
            className="scrim relative z-10 flex h-20 shrink-0 bg-canvas items-center gap-1.5 overflow-x-auto px-[45vw] [scrollbar-width:none]"
          >
            {onStrip.map((one) => (
              <button
                key={one.id}
                type="button"
                data-strip={one.id}
                aria-label={`Photo ${items.indexOf(one) + 1}${drafts[one.id] ? ", blurred" : ""}`}
                aria-current={one.id === item.id || undefined}
                onClick={() => go(one.id)}
                className={cn(
                  "relative h-12 shrink-0 overflow-hidden rounded-md bg-raised transition-[scale,opacity] duration-300 ease-spring",
                  one.id === item.id
                    ? "scale-[1.18] opacity-100"
                    : "opacity-55 hover:opacity-100",
                  one.id === item.id && "mx-1.5",
                )}
                style={
                  {
                    aspectRatio: shape(one),
                    "--soft": one.blurDataURL
                      ? `url("${one.blurDataURL}")`
                      : undefined,
                  } as CSSProperties
                }
              >
                {one.thumbnailUrl ? (
                  <img
                    src={one.thumbnailUrl}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    draggable={false}
                    className="size-full object-cover"
                  />
                ) : null}
                {drafts[one.id]?.spots.map((spot) => (
                  <span
                    key={spot.key}
                    className="blur-spot"
                    style={windowOnto(spot)}
                  />
                ))}
              </button>
            ))}
          </div>
        ) : (
          <div
            data-bar
            className="scrim relative z-10 h-6 shrink-0 bg-canvas"
          />
        )}
      </div>
    </dialog>
  );
}

const hint = (spots: number) =>
  spots === 0
    ? "Tap your face, or drag over it"
    : "Move it around, or pull a corner";

const tileOf = (id: string) =>
  document.querySelector<HTMLElement>(`[data-fly="photo:${CSS.escape(id)}"]`);

/** The small copy is there already; the sharp one goes over it. */
function Picture({ item }: { item: MediaItem }) {
  const [ready, setReady] = useState(false);
  return (
    <>
      {item.thumbnailUrl ? (
        <img
          src={item.thumbnailUrl}
          alt=""
          draggable={false}
          className="pointer-events-none absolute inset-0 size-full object-cover"
        />
      ) : null}
      {item.displayUrl ? (
        <img
          src={item.displayUrl}
          alt={item.caption || item.filename}
          decoding="async"
          draggable={false}
          onLoad={() => setReady(true)}
          className={cn(
            "pointer-events-none absolute inset-0 size-full object-cover transition-opacity duration-200",
            ready ? "opacity-100" : "opacity-0",
          )}
        />
      ) : null}
    </>
  );
}
