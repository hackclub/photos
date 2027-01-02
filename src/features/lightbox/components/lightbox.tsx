"use client";

import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import {
  type ReactNode,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useConstrainedImages } from "@/components/layout/image-budget";
import { useViewer } from "@/components/layout/viewer-provider";
import { part, shock } from "@/components/motion/physics";
import { useStill } from "@/components/motion/use-jiggle";
import { Modal } from "@/components/ui/dialog";
import {
  BOTTOM,
  EASE,
  fitInto,
  inHand,
  moveOnto,
  type Rect,
  rectOf,
  TOP,
} from "@/features/lightbox/lib/geometry";
import { loadPhotoInfo } from "@/features/lightbox/lib/photo-info";
import { type Hand, useGestures } from "@/features/lightbox/lib/use-gestures";
import { useLike } from "@/features/lightbox/lib/use-like";
import { createLightboxZoom } from "@/features/lightbox/lib/zoom";
import type { MediaItem } from "@/lib/media-types";
import { InfoSheet, PANEL_WIDTH, SLIDE_MS } from "./info-sheet";
import { PhotoInfoPanel } from "./photo-info-panel";
import { Slides } from "./slides";
import { ViewerBar } from "./viewer-bar";

const PHONE = 900;
/** How much of a phone the info sheet takes. The photo gets the rest. */
const SHEET = 0.64;
const CLOSE_MS = 300;
const IDLE_MS = 2000;
/** More photos are loaded this long before the last one. */
const AHEAD = 6;
/** Coming off the wall, a touch too far and back. */
const LIFT = "cubic-bezier(0.22, 1.18, 0.36, 1)";

function useWindowSize() {
  const [size, setSize] = useState(() => ({
    w: window.innerWidth,
    h: window.innerHeight,
  }));
  useEffect(() => {
    const measure = () =>
      setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  return size;
}

/** Nothing but the photo once the mouse has been still for a moment. */
function useIdle() {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    if (!window.matchMedia("(hover: hover)").matches) return;
    let timer: ReturnType<typeof setTimeout>;
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = setTimeout(() => setIdle(true), IDLE_MS);
    };
    wake();
    window.addEventListener("pointermove", wake);
    window.addEventListener("focusin", wake);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", wake);
      window.removeEventListener("focusin", wake);
    };
  }, []);
  return idle;
}

/** The ones next to it, so that they're there when you go on. */
function usePreload(items: MediaItem[], index: number, infoOpen: boolean) {
  const constrained = useConstrainedImages();
  useEffect(() => {
    if (constrained) return;
    for (const step of [1, -1, 2, -2]) {
      const url = items[index + step]?.displayUrl;
      if (url) new Image().src = url;
    }
  }, [items, index, constrained]);
  useEffect(() => {
    if (!infoOpen) return;
    const timer = setTimeout(() => {
      for (const near of [items[index + 1], items[index - 1]]) {
        if (near) loadPhotoInfo(near.id);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [items, index, infoOpen]);
}

type Props = {
  items: MediaItem[];
  currentId: string;
  /** Where on the wall it was pressed. */
  origin: DOMRect | null;
  getThumb: (id: string) => HTMLElement | null;
  onChange: (id: string) => void;
  onClose: () => void;
  onNearEnd: () => void;
  onDeleted: (id: string) => void;
  onPatched: (id: string, changes: Partial<MediaItem>) => void;
};

/**
 * One photo, big. It grows out of its place on the wall and shrinks back into
 * it: one animation on the stage itself, so it listens to you all the way.
 */
export function Lightbox(props: Props) {
  const index = props.items.findIndex((item) => item.id === props.currentId);
  // Gone from the wall, by someone else.
  const isGone = index < 0;
  const { onClose } = props;
  useEffect(() => {
    if (isGone) onClose();
  }, [isGone, onClose]);
  return isGone ? null : <Viewer {...props} index={index} />;
}

function Viewer({
  items,
  index,
  currentId,
  origin,
  getThumb,
  onChange,
  onClose,
  onNearEnd,
  onDeleted,
  onPatched,
}: Props & { index: number }) {
  const item = items[index];
  const viewer = useViewer();
  const still = useStill();
  const screen = useWindowSize();
  const idle = useIdle();
  const [infoOpen, setInfoOpen] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [zoom] = useState(createLightboxZoom);
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const gone = useRef(false);

  const isPhone = screen.w < PHONE;
  const sheetHeight = Math.round(screen.h * SHEET);
  const width = infoOpen && !isPhone ? screen.w - PANEL_WIDTH : screen.w;
  const height =
    screen.h - TOP - BOTTOM - (infoOpen && isPhone ? sheetHeight : 0);
  const spot = fitInto(item, { x: 0, y: TOP, w: width, h: height });
  const onto = (to: Rect) => moveOnto(spot, to, { w: width, h: screen.h });
  const slideMs = still ? 0 : SLIDE_MS;

  const like = useLike(item, viewer !== null);
  const toggleLike = () => {
    if (viewer && !like.liked && !still) {
      stage.current?.animate(
        { scale: [1, 1.045, 0.985, 1], offset: [0, 0.25, 0.55, 1] },
        { duration: 420, easing: "ease-out" },
      );
    }
    void like.toggle();
  };
  usePreload(items, index, infoOpen);

  const close = (from?: Hand) => {
    if (gone.current) return;
    gone.current = true;
    // Let go, and it carries on from your hand to its place on the wall.
    const { s, x, y } = zoom.now;
    const low = TOP + height / 2 - screen.h / 2;
    const hand = from
      ? `translate(${from.x}px, ${from.y}px) rotate(${from.turn}deg) scale(${inHand(from.x, from.y)})`
      : s === 1
        ? "none"
        : `translate(${x}px, ${y + low * (1 - s)}px) scale(${s})`;
    release();
    zoom.reset();
    setLeaving(true);
    const thumb = getThumb(currentId);
    part(null, thumb);
    const rect = thumb?.getBoundingClientRect();
    const visible =
      rect && rect.width > 0 && rect.bottom > 0 && rect.top < screen.h;
    const land = () => {
      onClose();
      // It lands, and the photos around it feel it.
      if (visible) {
        const middle = rect.x + rect.width / 2;
        shock({ x: middle, y: rect.y + rect.height / 2 }, 0.9);
      }
    };
    if (still || !stage.current) return land();
    const away = `${hand === "none" ? "translateY(24px)" : hand} scale(0.9)`;
    const flight = stage.current.animate(
      visible
        ? [{ transform: hand }, { transform: onto(rectOf(rect)) }]
        : [
            { transform: hand, opacity: 1 },
            { transform: away, opacity: 0 },
          ],
      { duration: CLOSE_MS, easing: EASE, fill: "forwards" },
    );
    // The browser may never say it's done, in a tab you don't see.
    const late = new Promise((resolve) => setTimeout(resolve, CLOSE_MS + 700));
    void Promise.race([flight.finished.catch(() => {}), late]).then(land);
  };

  // The next key can come before React has drawn the last one.
  const wanted = useRef(currentId);
  const step = (by: number) => {
    const at = items.findIndex(({ id }) => id === wanted.current);
    const next = items[at + by];
    if (!next || gone.current) return;
    wanted.current = next.id;
    release();
    zoom.reset();
    onChange(next.id);
  };
  const { hand, settling, release, handlers } = useGestures({
    root,
    stage,
    zoom,
    canZoom: !item.mimeType.startsWith("video/"),
    width,
    height,
    isFirst: index === 0,
    isLast: index === items.length - 1,
    settleMs: slideMs,
    isLeaving: () => gone.current,
    onStep: step,
    onClose: close,
  });
  useLayoutEffect(() => {
    wanted.current = currentId;
    release();
    zoom.reset();
  }, [currentId, release, zoom]);

  // ---- coming off the wall -------------------------------------------------
  const enter = useEffectEvent(() => {
    // The rest of the wall gets out of its way, until this closes.
    part(
      origin
        ? {
            x: origin.left + origin.width / 2,
            y: origin.top + origin.height / 2,
          }
        : { x: screen.w / 2, y: screen.h / 2 },
    );
    if (!origin || still) return;
    const from = onto(rectOf(origin));
    stage.current?.animate(
      [
        { transform: `${from} rotate(0deg)` },
        { transform: `${from} rotate(-5deg)`, offset: 0.12 },
        { transform: "none" },
      ],
      { duration: 460, easing: LIFT },
    );
  });
  useLayoutEffect(() => {
    enter();
    return () => part(null);
  }, []);

  // ---- making room for the details -----------------------------------------
  useLayoutEffect(() => {
    zoom.listen(setZoomed);
    zoom.fit(
      {
        w: spot.w,
        h: spot.h,
        boxW: width,
        boxH: height,
        cx: width / 2,
        cy: TOP + height / 2,
      },
      still,
    );
  }, [zoom, spot.w, spot.h, width, height, still]);
  const toggleInfo = (open = !infoOpen) => {
    zoom.reset();
    setInfoOpen(open);
  };
  // It takes its new place at once and only looks like it's still on the way,
  // so nothing has to be laid out twice.
  const before = useRef({ infoOpen, spot });
  useLayoutEffect(() => {
    const last = before.current;
    before.current = { infoOpen, spot };
    if (last.infoOpen === infoOpen || still) return;
    stage.current?.animate(
      { transform: [onto(last.spot), "none"] },
      { duration: SLIDE_MS, easing: EASE },
    );
  });

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const target = event.target as Element;
    // Typing, or in a dialog on top of this one.
    if (target.closest?.("input, textarea, [contenteditable]")) return;
    const dialog = target.closest?.("dialog");
    if (dialog && !dialog.contains(root.current)) return;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      step(event.key === "ArrowRight" ? 1 : -1);
    } else if (event.repeat || event.metaKey || event.ctrlKey) return;
    else if (event.key === "i") toggleInfo();
    else if (event.key === "l") toggleLike();
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => onKey(event);
    // On the way down: dialogs keep their keys from whatever is behind them.
    window.addEventListener("keydown", listen, true);
    return () => window.removeEventListener("keydown", listen, true);
  }, []);

  const isNearEnd = index >= items.length - AHEAD;
  const nearEnd = useEffectEvent(onNearEnd);
  // biome-ignore lint/correctness/useExhaustiveDependencies: again when there are more
  useEffect(() => {
    if (isNearEnd) nearEnd();
  }, [isNearEnd, items.length]);

  const barShown = !leaving && !zoomed && hand.y === 0 && (!idle || infoOpen);
  const bar = {
    opacity: barShown ? 1 : 0,
    pointerEvents: barShown ? "auto" : "none",
  } as const;
  const dimmed = hand.y ? Math.max(0.25, 1 - Math.abs(hand.y) / 420) : 1;

  return (
    <Modal
      onClose={() => close()}
      aria-label={item.caption || item.filename}
      className="backdrop:hidden"
    >
      <div
        ref={root}
        className="absolute inset-0 select-none calm:[&_*]:!transition-none"
      >
        <div
          className="scrim slow absolute inset-0 bg-black"
          style={{
            opacity: leaving ? 0 : dimmed,
            transition: hand.y || still ? "none" : `opacity 260ms ${EASE}`,
          }}
        />
        <div
          ref={stage}
          className="absolute inset-y-0 left-0 isolate touch-none overflow-hidden"
          style={{
            width,
            // Its place on the wall can be where the details were.
            ...(leaving && { overflow: "visible", zIndex: 50 }),
            cursor: zoomed ? "grab" : idle && !infoOpen ? "none" : "default",
          }}
          {...handlers}
        >
          <Slides
            items={items}
            index={index}
            alone={leaving}
            hand={hand}
            settleMs={settling ? slideMs : 0}
            width={width}
            height={height}
            attachZoom={zoom.attach}
          />
        </div>
        <ViewerBar
          item={item}
          like={{ ...like, toggle: async () => toggleLike() }}
          infoOpen={infoOpen}
          onInfo={() => toggleInfo()}
          onClose={() => close()}
          onDeleted={() => {
            const next = items[index + 1] ?? items[index - 1];
            if (next) onChange(next.id);
            else onClose();
            onDeleted(item.id);
          }}
          style={{ width, ...bar }}
        />
        {index > 0 ? (
          <Arrow
            label="Previous"
            style={{ left: 12, ...bar }}
            go={() => step(-1)}
          >
            <IconChevronLeft size={26} stroke={2.25} />
          </Arrow>
        ) : null}
        {index < items.length - 1 ? (
          <Arrow
            label="Next"
            style={{ left: width - 60, ...bar }}
            go={() => step(1)}
          >
            <IconChevronRight size={26} stroke={2.25} />
          </Arrow>
        ) : null}
        <InfoSheet
          open={infoOpen && !leaving}
          ms={still ? 0 : leaving ? CLOSE_MS : SLIDE_MS}
          phone={isPhone ? { height: sheetHeight, screen: screen.h } : null}
          onClose={() => toggleInfo(false)}
        >
          {(drag) => (
            <PhotoInfoPanel
              item={item}
              drag={drag}
              onClose={() => toggleInfo(false)}
              onPatched={(changes) => onPatched(item.id, changes)}
            />
          )}
        </InfoSheet>
      </div>
    </Modal>
  );
}

function Arrow({
  label,
  style,
  go,
  children,
}: {
  label: string;
  style: { left: number };
  go: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      data-no-gesture
      aria-label={label}
      onClick={go}
      style={style}
      className="viewer-bar absolute top-1/2 z-30 hidden size-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white transition-[opacity,background-color] duration-200 hover:bg-black/75 md:flex"
    >
      {children}
    </button>
  );
}
