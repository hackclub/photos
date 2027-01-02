"use client";

import {
  IconChevronLeft,
  IconChevronRight,
  IconDownload,
  IconHeart,
  IconHeartFilled,
  IconInfoCircle,
  IconShare3,
  IconX,
} from "@tabler/icons-react";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useConstrainedImages } from "@/components/layout/image-budget-provider";
import { part, shock } from "@/components/motion/physics";
import { useStill } from "@/components/motion/use-jiggle";
import LoadingSpinner from "@/components/ui/loading-spinner";
import { aspectOf, mediaDate } from "@/features/gallery/lib/layout";
import { getDownloadUrl } from "@/features/gallery/media-actions";
import {
  createLightboxNavigation,
  visibleLightboxIndices,
} from "@/features/lightbox/lib/navigation";
import { loadPhotoInfo } from "@/features/lightbox/lib/photo-info";
import { createLightboxTransition } from "@/features/lightbox/lib/transition";
import { useLightboxRail } from "@/features/lightbox/lib/use-rail";
import { createLightboxZoom } from "@/features/lightbox/lib/zoom";
import { createShareLink } from "@/features/lightbox/sharing-actions";
import { toggleMediaLike } from "@/features/lightbox/social-actions";
import { cn } from "@/lib/cn";
import type { MediaItem } from "@/lib/media-types";
import { Clip } from "./clip";
import { LightboxMenu } from "./lightbox-menu";
import { PhotoInfoPanel } from "./photo-info-panel";

const TOP = 56;
const BOTTOM = 8;
const PANEL_W = 380;
/** How much of a phone the info sheet takes. The photo gets the rest. */
const SHEET = 0.64;
const SLIDE_MS = 340;
const CLOSE_MS = 300;
/** A flick has to go somewhere, or any quick touch would be one. */
const FLICK = 24;
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
/** The further you carry a photo, the more it shrinks into your hand. */
const inHand = (x: number, y: number) =>
  y ? Math.max(0.45, 1 - Math.hypot(x, y) / 520) : 1;
/** Coming off the wall, a touch too far and back. */
const LIFT = "cubic-bezier(0.22, 1.18, 0.36, 1)";
/** Letting go of a photo: it drops back and settles. */
const DROP = "cubic-bezier(0.22, 1.3, 0.36, 1)";

/**
 * Photos are a stack of prints. `d` is how far one is from being on top: the
 * ones you've seen (below 0) are tossed off to the left, the next one waits
 * underneath and grows as it's uncovered.
 */
function inStack(d: number, width: number) {
  if (d <= 0) {
    return { x: d * width * 1.12, y: d * d * 90, turn: d * 13, size: 1, on: 1 };
  }
  return {
    x: d * width * 0.16,
    y: d * 26,
    turn: d * 4,
    size: 1 - Math.min(d, 1) * 0.2,
    on: Math.max(0, 1 - d),
  };
}

const dayFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

type Rect = { x: number; y: number; w: number; h: number };

/** Display images that have been decoded; the close animation prefers these. */
const decoded = new Set<string>();

function trueAspect(item: MediaItem) {
  return item.width && item.height ? item.width / item.height : aspectOf(item);
}

function fitRect(aspect: number, box: Rect): Rect {
  let w = box.w;
  let h = w / aspect;
  if (h > box.h) {
    h = box.h;
    w = h * aspect;
  }
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

type Props = {
  items: MediaItem[];
  currentId: string;
  origin: DOMRect | null;
  getThumb: (id: string) => HTMLElement | null;
  onChange: (id: string) => void;
  onClose: () => void;
  onNearEnd?: () => void;
  onGhost: (id: string | null) => void;
  viewer: { id: string; isAdmin: boolean } | null;
  onDeleted: (id: string) => void;
  onPatched: (id: string, patch: Partial<MediaItem>) => void;
};

export function Lightbox({
  items,
  currentId,
  origin,
  getThumb,
  onChange,
  onClose,
  onNearEnd,
  onGhost,
  viewer,
  onDeleted,
  onPatched,
}: Props) {
  const constrained = useConstrainedImages();
  const index = Math.max(
    0,
    items.findIndex((item) => item.id === currentId),
  );
  const item = items[index];

  // No DOM clones or hidden grid ghosts: suspension cannot restart an entrance.
  const [phase, setPhase] = useState<"open" | "closing">("open");
  const [backdrop, setBackdrop] = useState(1);
  const reducedMotion = useStill();
  const [viewport, setViewport] = useState({
    w: typeof window === "undefined" ? 1280 : window.innerWidth,
    h: typeof window === "undefined" ? 800 : window.innerHeight,
  });
  const [panelOpen, setPanelOpen] = useState(false);
  /** Kept around while it slides away. */
  const [panelUsed, setPanelUsed] = useState(false);
  useEffect(() => {
    if (panelOpen) {
      setPanelUsed(true);
      return;
    }
    const timer = setTimeout(() => setPanelUsed(false), SLIDE_MS + 60);
    return () => clearTimeout(timer);
  }, [panelOpen]);
  const [offset, setOffset] = useState(0);
  const [dragY, setDragY] = useState(0);
  /** A photo you've picked up also follows sideways, and swings a little. */
  const [held, setHeld] = useState({ x: 0, turn: 0 });
  const [animating, setAnimating] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [likes, setLikes] = useState<
    Record<string, { liked: boolean; count: number }>
  >({});
  const [toast, setToast] = useState<string | null>(null);
  /** Nothing but the photo once the mouse has been still for a moment. */
  const [idle, setIdle] = useState(false);
  const root = useRef<HTMLDivElement | null>(null);
  const stage = useRef<HTMLDivElement | null>(null);
  const entered = useRef(false);

  const [transition] = useState(createLightboxTransition);
  const [navigation] = useState(() => createLightboxNavigation(currentId));
  const [zoom] = useState(createLightboxZoom);
  const ghostCallback = useRef(onGhost);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef({
    /** "spent": what's left of a pinch. It does nothing until you let go. */
    mode: "none" as "none" | "swipe" | "close" | "zoom" | "spent",
    startX: 0,
    startY: 0,
    startT: 0,
    moved: false,
    mouse: false,
  });
  const lastTap = useRef({ t: 0, x: 0, y: 0 });

  const isMobile = viewport.w < 900;
  const stageW = panelOpen && !isMobile ? viewport.w - PANEL_W : viewport.w;
  const sheetH = isMobile ? Math.round(viewport.h * SHEET) : 0;
  const boxH = viewport.h - TOP - BOTTOM - (panelOpen ? sheetH : 0);
  const slideMs = reducedMotion ? 0 : SLIDE_MS;
  /** Closing the photo sends the details away with it. */
  const panelShown = panelOpen && phase === "open";
  const panelMs = reducedMotion ? 0 : phase === "open" ? SLIDE_MS : CLOSE_MS;
  const resetGestures = useCallback(() => {
    pointers.current.clear();
    gesture.current.mode = "none";
    gesture.current.moved = false;
    lastTap.current = { t: 0, x: 0, y: 0 };
    setOffset(0);
    setDragY(0);
    setHeld({ x: 0, turn: 0 });
  }, []);

  // ---- viewport / scroll lock ------------------------------------------
  useEffect(() => {
    const onResize = () =>
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", onResize);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("resize", onResize);
      document.body.style.overflow = previous;
    };
  }, []);

  // Cleanup also runs when React hides this tree. Resume without replaying entry.
  useLayoutEffect(() => {
    ghostCallback.current = onGhost;
  }, [onGhost]);

  useLayoutEffect(() => {
    transition.activate();
    resetGestures();
    setAnimating(false);
    setPhase("open");
    setBackdrop(1);
    ghostCallback.current(null);
    return () => {
      transition.dispose();
      pointers.current.clear();
      gesture.current.mode = "none";
      if (toastTimer.current !== null) clearTimeout(toastTimer.current);
      ghostCallback.current(null);
    };
  }, [transition, resetGestures]);

  // The photo grows out of the tile you pressed and shrinks back into it. It is
  // one animation on the stage itself: input works throughout, and nothing is
  // cloned or left behind.
  const rectToStage = useCallback(
    (rect: DOMRect) => {
      if (!item) return "none";
      const fit = fitRect(trueAspect(item), {
        x: 0,
        y: TOP,
        w: stageW,
        h: boxH,
      });
      const scale = Math.max(rect.width / fit.w, rect.height / fit.h);
      const dx = rect.left + rect.width / 2 - (fit.x + fit.w / 2);
      const dy = rect.top + rect.height / 2 - (fit.y + fit.h / 2);
      // The stage scales around its own centre, not the photo's.
      const ox = (fit.x + fit.w / 2 - stageW / 2) * (1 - scale);
      const oy = (fit.y + fit.h / 2 - viewport.h / 2) * (1 - scale);
      return `translate(${dx + ox}px, ${dy + oy}px) scale(${scale})`;
    },
    [item, stageW, boxH, viewport.h],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, on open
  useLayoutEffect(() => {
    if (entered.current || !origin || !stage.current) return;
    entered.current = true;
    if (reducedMotion) return;
    stage.current.animate(
      [
        { transform: `${rectToStage(origin)} rotate(0deg)` },
        { transform: `${rectToStage(origin)} rotate(-5deg)`, offset: 0.12 },
        { transform: "none" },
      ],
      { duration: 460, easing: LIFT },
    );
  }, []);
  // Opening the info gives the photo less room. It takes its new place at once
  // and only looks like it's still on the way, so nothing has to be laid out
  // twice.
  const fitted = item
    ? fitRect(trueAspect(item), { x: 0, y: TOP, w: stageW, h: boxH })
    : null;
  const fitW = fitted?.w ?? 1;
  const fitH = fitted?.h ?? 1;
  useLayoutEffect(() => {
    zoom.listen(setZoomed);
    zoom.fit(
      {
        w: fitW,
        h: fitH,
        boxW: stageW,
        boxH,
        cx: stageW / 2,
        cy: TOP + boxH / 2,
      },
      reducedMotion,
    );
  }, [zoom, fitW, fitH, stageW, boxH, reducedMotion]);
  const lastFit = useRef({ open: panelOpen, fit: fitted });
  useLayoutEffect(() => {
    const before = lastFit.current;
    lastFit.current = { open: panelOpen, fit: fitted };
    if (before.open === panelOpen || !before.fit || reducedMotion) return;
    const { x, y, w, h } = before.fit;
    stage.current?.animate(
      [
        { transform: rectToStage(new DOMRect(x, y, w, h)) },
        { transform: "none" },
      ],
      { duration: SLIDE_MS, easing: EASE },
    );
  });
  const togglePanel = useCallback(
    (open?: boolean) => {
      zoom.reset();
      setPanelOpen((now) => open ?? !now);
    },
    [zoom],
  );

  // A phone keyboard covers the bottom of the page; sit on top of it.
  const [keyboard, setKeyboard] = useState(0);
  useEffect(() => {
    const view = window.visualViewport;
    if (!view || !panelOpen) return;
    const measure = () =>
      setKeyboard(
        Math.max(
          0,
          Math.round(window.innerHeight - view.height - view.offsetTop),
        ),
      );
    measure();
    view.addEventListener("resize", measure);
    view.addEventListener("scroll", measure);
    return () => {
      view.removeEventListener("resize", measure);
      view.removeEventListener("scroll", measure);
      setKeyboard(0);
    };
  }, [panelOpen]);

  // Pull the sheet down by its top to put it away.
  const sheet = useRef<HTMLElement | null>(null);
  const pull = useRef<{ y: number; t: number } | null>(null);
  const sheetDrag: React.HTMLAttributes<HTMLElement> = {
    onPointerDown: (event) => {
      if (!isMobile || (event.target as Element).closest("a, button")) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      pull.current = { y: event.clientY, t: performance.now() };
    },
    onPointerMove: (event) => {
      if (!pull.current || !sheet.current) return;
      const dy = Math.max(-12, event.clientY - pull.current.y);
      sheet.current.style.transition = "none";
      sheet.current.style.transform = `translateY(${dy}px)`;
    },
    onPointerUp: (event) => {
      const from = pull.current;
      pull.current = null;
      if (!from || !sheet.current) return;
      const dy = event.clientY - from.y;
      const fast = dy / Math.max(1, performance.now() - from.t) > 0.5;
      sheet.current.style.transition = `transform ${SLIDE_MS}ms ${EASE}`;
      sheet.current.style.transform =
        dy > 90 || fast ? "translateY(100%)" : "none";
      if (dy > 90 || fast) togglePanel(false);
    },
    onPointerCancel: () => {
      pull.current = null;
      if (sheet.current) sheet.current.style.transform = "none";
    },
  };

  // The rest of the wall gets out of its way, until this closes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, on open
  useLayoutEffect(() => {
    part(
      origin
        ? {
            x: origin.left + origin.width / 2,
            y: origin.top + origin.height / 2,
          }
        : { x: viewport.w / 2, y: viewport.h / 2 },
    );
    return () => part(null);
  }, []);

  // ---- helpers -----------------------------------------------------------
  useLayoutEffect(() => {
    zoom.reset();
    resetGestures();
    setAnimating(false);
    navigation.sync(currentId);
    transition.reset();
  }, [currentId, zoom, resetGestures, transition, navigation]);

  const flashToast = useCallback(
    (message: string) => {
      if (transition.phase === "disposed" || transition.phase === "closing")
        return;
      if (toastTimer.current !== null) clearTimeout(toastTimer.current);
      setToast(message);
      toastTimer.current = setTimeout(() => setToast(null), 2200);
    },
    [transition],
  );

  const requestClose = useCallback(() => {
    const token = transition.begin("closing");
    if (token === null) return;
    // Let go, and it carries on from your hand to its place on the wall.
    const { s, x, y } = zoom.now;
    // The stage scales around its own middle, the photo around a lower one.
    const low = TOP + boxH / 2 - viewport.h / 2;
    const hand =
      dragY || held.x
        ? `translate(${held.x}px, ${dragY}px) rotate(${held.turn}deg) scale(${inHand(held.x, dragY)})`
        : s !== 1
          ? `translate(${x}px, ${y + low * (1 - s)}px) scale(${s})`
          : "none";
    resetGestures();
    zoom.reset();
    setAnimating(false);
    setPhase("closing");
    setBackdrop(0);
    if (toastTimer.current !== null) clearTimeout(toastTimer.current);
    onGhost(null);
    const thumb = getThumb(currentId);
    part(null, thumb);
    const rect = thumb?.getBoundingClientRect();
    const onScreen =
      rect &&
      rect.width > 0 &&
      rect.bottom > 0 &&
      rect.top < window.innerHeight;
    let flight: Animation | undefined;
    if (!reducedMotion) {
      flight = stage.current?.animate(
        onScreen
          ? [{ transform: hand }, { transform: rectToStage(rect) }]
          : [
              { transform: hand, opacity: 1 },
              {
                transform: `${hand === "none" ? "translateY(24px)" : hand} scale(0.9)`,
                opacity: 0,
              },
            ],
        { duration: CLOSE_MS, easing: EASE, fill: "forwards" },
      );
    }
    let done = false;
    const land = () => {
      if (done || transition.phase !== "closing") return;
      done = true;
      onClose();
      // It lands, and the photos around it feel it.
      if (rect && onScreen) {
        shock({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }, 0.9);
      }
    };
    // When it has really landed. A clock would cut it short on a slow phone,
    // so that's only there in case the browser never says so.
    if (flight) flight.onfinish = land;
    transition.schedule(token, flight ? CLOSE_MS + 700 : 0, land);
  }, [
    transition,
    resetGestures,
    zoom,
    boxH,
    viewport.h,
    onClose,
    onGhost,
    reducedMotion,
    getThumb,
    currentId,
    rectToStage,
    dragY,
    held,
  ]);

  const settle = useCallback(() => {
    const token = transition.begin("settling");
    if (token === null) return;
    resetGestures();
    setBackdrop(1);
    setAnimating(true);
    transition.schedule(token, slideMs, () => {
      setAnimating(false);
      transition.finish(token);
    });
  }, [transition, resetGestures, slideMs]);

  const commit = useCallback(
    (delta: number) => {
      if (transition.phase === "closing" || transition.phase === "disposed")
        return;
      const target = navigation.move(items, delta);
      if (!target) {
        if (offset || dragY) settle();
        return;
      }
      // Input owns the destination immediately. Animation only follows it;
      // newer input cancels settling, not navigation.
      transition.reset();
      resetGestures();
      zoom.reset();
      setBackdrop(1);
      setAnimating(false);
      onChange(target);
    },
    [
      items,
      navigation,
      offset,
      dragY,
      onChange,
      transition,
      resetGestures,
      zoom,
      settle,
    ],
  );

  useEffect(() => {
    if (!window.matchMedia("(hover: hover)").matches) return;
    let timer: ReturnType<typeof setTimeout>;
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = setTimeout(() => setIdle(true), 2000);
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

  const likeRef = useRef<() => void>(() => {});
  // keyboard
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("input, textarea, [contenteditable=true]")) return;
      if (["Escape", "ArrowRight", "ArrowLeft"].includes(event.key))
        event.preventDefault();
      if (event.key === "Escape") void requestClose();
      else if (event.key === "ArrowRight") commit(1);
      else if (event.key === "ArrowLeft") commit(-1);
      else if (
        event.key === "i" &&
        !event.repeat &&
        transition.phase === "open"
      )
        togglePanel();
      else if (event.key === "l" && !event.repeat && !event.metaKey)
        likeRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [commit, requestClose, transition, togglePanel]);

  // preload neighbours' display images + ask for more near the end
  useEffect(() => {
    for (const offsetIndex of constrained ? [] : [1, -1, 2, -2]) {
      const neighbour = items[index + offsetIndex];
      if (neighbour?.displayUrl) {
        const image = new Image();
        image.decoding = "async";
        image.src = neighbour.displayUrl;
      }
    }
    if (index >= items.length - 6) onNearEnd?.();
  }, [index, items, onNearEnd, constrained]);

  // With the info open, the next photo's is ready too.
  useEffect(() => {
    if (!panelOpen) return;
    const timer = setTimeout(() => {
      for (const near of [items[index + 1], items[index - 1]]) {
        if (near) void loadPhotoInfo(near.id);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [panelOpen, index, items]);

  // like state
  const currentLike = item ? likes[item.id] : undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: fetch once per photo
  useEffect(() => {
    if (!item || likes[item.id]) return;
    let cancelled = false;
    // Racing past photos shouldn't ask about every one of them.
    const timer = setTimeout(async () => {
      const response = await fetch(`/api/photo/${item.id}?likes`).catch(
        () => null,
      );
      if (cancelled || !response?.ok) return;
      const like: { liked: boolean; likeCount: number } = await response.json();
      setLikes((prev) =>
        // You were faster.
        prev[item.id]
          ? prev
          : {
              ...prev,
              [item.id]: { liked: like.liked, count: like.likeCount },
            },
      );
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [item?.id]);

  const toggleLike = async () => {
    if (!item || !viewer) {
      flashToast("Sign in to like photos");
      return;
    }
    const before = currentLike ?? { liked: false, count: item.likeCount ?? 0 };
    if (!before.liked && !reducedMotion) {
      stage.current?.animate(
        [
          { scale: 1 },
          { scale: 1.045, offset: 0.25 },
          { scale: 0.985, offset: 0.55 },
          { scale: 1 },
        ],
        { duration: 420, easing: "ease-out" },
      );
    }
    setLikes((prev) => ({
      ...prev,
      [item.id]: {
        liked: !before.liked,
        count: Math.max(0, before.count + (before.liked ? -1 : 1)),
      },
    }));
    const result = await toggleMediaLike(item.id);
    if (!result.success) {
      setLikes((prev) => ({ ...prev, [item.id]: before }));
    }
  };

  useEffect(() => {
    likeRef.current = () => void toggleLike();
  });

  const download = async () => {
    if (!item) return;
    const result = await getDownloadUrl(item.id);
    if (!result.success || !result.url) {
      flashToast("Couldn't start the download");
      return;
    }
    const link = document.createElement("a");
    link.href = result.url;
    link.download = item.filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const share = async () => {
    if (!item) return;
    const result = await createShareLink(item.id, "view");
    if (!result.success || !result.token) {
      flashToast(viewer ? "Couldn't create a link" : "Sign in to share");
      return;
    }
    const url = `${window.location.origin}/share/${result.token}`;
    try {
      await navigator.clipboard.writeText(url);
      flashToast("Link copied");
    } catch {
      flashToast(url);
    }
  };

  // ---- gestures ------------------------------------------------------------
  const isVideo = item?.mimeType.startsWith("video/") ?? false;

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("[data-no-gesture]")) return;
    if (event.button !== 0) return;
    if (transition.phase === "closing" || transition.phase === "disposed")
      return;
    transition.reset();
    setAnimating(false);
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
    const g = gesture.current;
    const fingers = [...pointers.current.values()];
    if (fingers.length === 1) {
      g.mode = "none";
      g.startX = event.clientX;
      g.startY = event.clientY;
      g.startT = performance.now();
      g.moved = false;
      g.mouse = event.pointerType === "mouse";
      // Catches it if it was still going.
      if (zoom.zoomed) zoom.grab(fingers);
      return;
    }
    // A second finger makes it a pinch, whatever the first one was up to.
    if (g.mode === "swipe" || g.mode === "close") {
      setAnimating(true);
      setOffset(0);
      setDragY(0);
      setHeld({ x: 0, turn: 0 });
      setBackdrop(1);
    }
    g.moved = true;
    g.mode = isVideo ? "spent" : "zoom";
    if (!isVideo) zoom.grab(fingers);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (transition.phase !== "open") return;
    const tracked = pointers.current.get(event.pointerId);
    if (!tracked) return;
    tracked.x = event.clientX;
    tracked.y = event.clientY;
    const g = gesture.current;
    const fingers = [...pointers.current.values()];
    const dx = event.clientX - g.startX;
    const dy = event.clientY - g.startY;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) g.moved = true;

    if (g.mode === "none" && g.moved && zoom.zoomed) {
      g.mode = "zoom";
      // From here, so it doesn't skip the bit that told us.
      zoom.grab(fingers);
    }
    if (g.mode === "zoom") {
      zoom.drag(fingers, performance.now());
      return;
    }
    if (g.mode === "none" && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
      g.mode = Math.abs(dx) > Math.abs(dy) ? "swipe" : "close";
    }
    if (g.mode === "swipe") {
      const atEdge =
        (dx > 0 && index === 0) || (dx < 0 && index === items.length - 1);
      setOffset(atEdge ? dx * 0.3 : dx);
    } else if (g.mode === "close") {
      setDragY(dy);
      // Held by its left half it swings one way, by its right half the other.
      const grip = (g.startX - stageW / 2) / (stageW / 2);
      setHeld({ x: dx, turn: (dx / stageW) * 16 + (dy / boxH) * grip * 14 });
      setBackdrop(Math.max(0.25, 1 - Math.abs(dy) / 420));
    }
  };

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (transition.phase !== "open") return;
    const g = gesture.current;
    const wasTracked = pointers.current.delete(event.pointerId);
    if (!wasTracked) return;
    const left = [...pointers.current.values()];
    if (left.length > 0) {
      if (g.mode !== "zoom") return;
      // The finger that stays keeps hold of a zoomed photo. If it isn't zoomed
      // any more, that finger must not turn into a swipe.
      if (zoom.zoomed) {
        zoom.grab(left);
      } else {
        g.mode = "spent";
        zoom.settle();
      }
      return;
    }
    const dx = event.clientX - g.startX;
    const dy = event.clientY - g.startY;
    const dt = Math.max(1, performance.now() - g.startT);

    if (g.mode === "swipe") {
      const fast = Math.abs(dx) > FLICK && Math.abs(dx) / dt > 0.45;
      if (Math.abs(dx) > stageW * 0.22 || fast) {
        commit(dx < 0 ? 1 : -1);
      } else {
        settle();
      }
    } else if (g.mode === "close") {
      const fast = Math.abs(dy) > FLICK && Math.abs(dy) / dt > 0.6;
      if (Math.abs(dy) > 110 || fast) {
        requestClose();
      } else {
        settle();
      }
    } else if (g.mode === "zoom") {
      zoom.drop(performance.now());
    } else if (g.mode === "none" && !g.moved) {
      const now = performance.now();
      const tap = lastTap.current;
      if (
        !g.mouse &&
        !isVideo &&
        now - tap.t < 300 &&
        Math.hypot(event.clientX - tap.x, event.clientY - tap.y) < 30
      ) {
        zoom.toggle(event.clientX, event.clientY);
        lastTap.current = { t: 0, x: 0, y: 0 };
      } else {
        if (zoom.zoomed) zoom.settle();
        lastTap.current = { t: now, x: event.clientX, y: event.clientY };
      }
    }
    g.mode = "none";
  };

  // Cancellation is not a release: never navigate, close or double-tap.
  const onPointerCancel = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    resetGestures();
    zoom.settle();
    if (transition.phase === "open") settle();
  };

  // The browser answers a trackpad pinch by zooming the whole page, and a
  // sideways scroll by leaving it. Only a listener that isn't passive can say
  // no, and React's are.
  const mayZoom = (target: EventTarget | null) =>
    !isVideo &&
    pointers.current.size === 0 &&
    transition.phase !== "closing" &&
    transition.phase !== "disposed" &&
    !sheet.current?.contains(target as Node);
  const onWheel = useEffectEvent((event: WheelEvent) => {
    const onStage = stage.current?.contains(event.target as Node);
    // Menus and details still scroll.
    if (!event.ctrlKey && !onStage) return;
    event.preventDefault();
    if (mayZoom(event.target)) zoom.wheel(event);
  });
  // Safari has its own events for it. On an iPhone they come on top of the
  // touches, which are dealt with already.
  const safariScale = useRef(1);
  const onSafariPinch = useEffectEvent((event: Event) => {
    event.preventDefault();
    const { scale, clientX, clientY } = event as Event & {
      scale: number;
      clientX: number;
      clientY: number;
    };
    if (event.type === "gesturestart") {
      safariScale.current = 1;
      return;
    }
    if (!mayZoom(event.target) || !(scale > 0)) return;
    zoom.squeeze(scale / safariScale.current, clientX, clientY);
    safariScale.current = scale;
  });
  const here = Boolean(item);
  useEffect(() => {
    const node = root.current;
    if (!here || !node) return;
    const wheel = (event: WheelEvent) => onWheel(event);
    const pinch = (event: Event) => onSafariPinch(event);
    node.addEventListener("wheel", wheel, { passive: false });
    node.addEventListener("gesturestart", pinch, { passive: false });
    node.addEventListener("gesturechange", pinch, { passive: false });
    return () => {
      node.removeEventListener("wheel", wheel);
      node.removeEventListener("gesturestart", pinch);
      node.removeEventListener("gesturechange", pinch);
    };
  }, [here]);

  if (!item || typeof document === "undefined") return null;

  const like = currentLike ?? { liked: false, count: item.likeCount ?? 0 };
  const chromeVisible =
    phase === "open" && !zoomed && dragY === 0 && (!idle || panelOpen);
  const date = mediaDate(item);
  const day = dayFormat.format(date);
  const subtitle = [item.event?.name, day].filter(Boolean).join(" · ");

  return createPortal(
    <div
      ref={root}
      className="fixed inset-0 z-[100] select-none calm:[&_*]:!transition-none"
      role="dialog"
      aria-modal="true"
      aria-label={item.caption || item.filename}
    >
      <div
        className="scrim slow absolute inset-0"
        style={{
          backgroundColor: "#000",
          opacity: backdrop,
          transition: dragY || reducedMotion ? "none" : `opacity 260ms ${EASE}`,
        }}
      />

      {/* stage */}
      <div
        ref={stage}
        className="absolute inset-y-0 left-0 isolate touch-none overflow-hidden"
        style={{
          width: stageW,
          // Its place on the wall can be where the details were: fly over them.
          ...(phase === "closing" ? { overflow: "visible", zIndex: 50 } : null),
          cursor: zoomed ? "grab" : idle && !panelOpen ? "none" : "default",
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onLostPointerCapture={onPointerCancel}
        onDoubleClick={(event) => {
          if ((event.target as HTMLElement).closest("[data-no-gesture]"))
            return;
          // Phones send this for a double tap too, which is done by now.
          if (isVideo || !gesture.current.mouse) return;
          if (transition.phase !== "open") return;
          zoom.toggle(event.clientX, event.clientY);
        }}
      >
        <Slides
          items={items}
          index={index}
          currentId={currentId}
          alone={phase === "closing"}
          reducedMotion={reducedMotion}
          constrained={constrained}
          offset={offset}
          held={held}
          dragY={dragY}
          zoomRef={zoom.attach}
          width={stageW}
          height={boxH}
          animating={animating}
          duration={slideMs}
        />
      </div>

      {/* top bar */}
      <div
        data-no-gesture
        className="viewer-bar absolute left-0 top-0 z-30 flex h-14 touch-none items-center gap-1 px-2 text-white transition-opacity duration-200 sm:px-3"
        style={{
          width: stageW,
          opacity: chromeVisible ? 1 : 0,
          pointerEvents: chromeVisible ? "auto" : "none",
        }}
      >
        <ChromeButton label="Close" onClick={() => void requestClose()}>
          <IconX size={23} stroke={2.25} />
        </ChromeButton>
        <div className="ml-1 min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold leading-tight text-ink">
            {item.caption || item.event?.name || item.filename}
          </p>
          {item.caption ? (
            <p className="truncate text-[13px] font-medium text-ink-2">
              {subtitle}
            </p>
          ) : (
            <p className="truncate text-[13px] font-medium text-ink-2">{day}</p>
          )}
        </div>
        <ChromeButton
          label={like.liked ? "Unlike" : "Like"}
          onClick={toggleLike}
          wide={like.count > 0}
        >
          {like.liked ? (
            <span className="heart-pop">
              <IconHeartFilled size={22} className="text-hc-red" />
            </span>
          ) : (
            <IconHeart size={22} stroke={2.25} />
          )}
          {like.count > 0 ? (
            <span className="text-[15px] font-bold tabular-nums">
              {like.count}
            </span>
          ) : null}
        </ChromeButton>
        <ChromeButton label="Share link" onClick={share}>
          <IconShare3 size={22} stroke={2.25} />
        </ChromeButton>
        <ChromeButton label="Download" onClick={download}>
          <IconDownload size={22} stroke={2.25} />
        </ChromeButton>
        <ChromeButton
          label="Info"
          active={panelOpen}
          onIntent={() => void loadPhotoInfo(item.id)}
          onClick={() => togglePanel()}
        >
          <IconInfoCircle size={22} stroke={2.25} />
        </ChromeButton>
        <LightboxMenu
          item={item}
          viewer={viewer}
          onDeleted={() => {
            const next = items[index + 1] ?? items[index - 1];
            onDeleted(item.id);
            if (next) onChange(next.id);
            else onClose();
          }}
          onMessage={flashToast}
          onPatched={(patch) => onPatched(item.id, patch)}
        />
      </div>

      {/* prev / next (desktop) */}
      {index > 0 ? (
        <NavArrow
          side="left"
          visible={chromeVisible}
          onClick={() => commit(-1)}
        >
          <IconChevronLeft size={26} stroke={2.25} />
        </NavArrow>
      ) : null}
      {index < items.length - 1 ? (
        <NavArrow
          side="right"
          visible={chromeVisible}
          stageW={stageW}
          onClick={() => commit(1)}
        >
          <IconChevronRight size={26} stroke={2.25} />
        </NavArrow>
      ) : null}

      {/* info panel */}
      <aside
        ref={sheet}
        data-no-gesture
        aria-label="About this photo"
        aria-hidden={!panelShown}
        className={cn(
          "absolute z-40 touch-pan-x touch-pan-y select-text bg-surface text-ink",
          isMobile
            ? "inset-x-0 rounded-t-[28px]"
            : "inset-y-0 right-0 will-change-transform",
        )}
        style={{
          width: isMobile ? undefined : PANEL_W,
          height: isMobile
            ? Math.min(sheetH, viewport.h - keyboard - TOP)
            : undefined,
          bottom: isMobile ? keyboard : undefined,
          transform: panelShown
            ? "none"
            : isMobile
              ? "translateY(100%)"
              : `translateX(${PANEL_W}px)`,
          // Leaves first, disappears after.
          transition: `transform ${panelMs}ms ${EASE}, visibility 0s ${panelShown ? 0 : panelMs}ms`,
          visibility: panelShown ? "visible" : "hidden",
        }}
      >
        {panelOpen || panelUsed ? (
          <PhotoInfoPanel
            item={item}
            viewer={viewer}
            onClose={() => togglePanel(false)}
            onPatched={(patch) => onPatched(item.id, patch)}
            drag={sheetDrag}
          />
        ) : null}
      </aside>

      {toast ? (
        <div className="pointer-events-none absolute bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-raised px-5 py-2.5 text-[15px] font-semibold text-ink shadow-xl">
          {toast}
        </div>
      ) : null}
    </div>,
    document.body,
  );
}

/** The photos themselves. While they slide, only this is drawn again. */
function Slides({
  items,
  index,
  currentId,
  alone,
  reducedMotion,
  constrained,
  offset,
  held,
  dragY,
  zoomRef,
  width,
  height,
  animating,
  duration,
}: {
  items: MediaItem[];
  index: number;
  currentId: string;
  /** Without its neighbours. */
  alone: boolean;
  reducedMotion: boolean;
  constrained: boolean;
  offset: number;
  held: { x: number; turn: number };
  dragY: number;
  /** Zooming happens on the element itself, without drawing any of this. */
  zoomRef: (node: HTMLDivElement | null) => void;
  width: number;
  height: number;
  animating: boolean;
  duration: number;
}) {
  const position = useLightboxRail(index, currentId, reducedMotion);
  const shown = alone
    ? [index]
    : visibleLightboxIndices(position, index, items.length);
  return shown.map((at) => {
    const active = at === index;
    return (
      <Slide
        key={items[at].id}
        item={items[at]}
        active={active}
        order={items.length - at}
        place={
          reducedMotion
            ? {
                x: (at - position) * width + offset,
                y: 0,
                turn: 0,
                size: 1,
                on: 1,
              }
            : inStack(at - position + offset / width, width)
        }
        x={active ? held.x : 0}
        y={active ? dragY : 0}
        turn={active ? held.turn : 0}
        lift={active ? inHand(held.x, dragY) : 1}
        width={width}
        top={TOP}
        height={height}
        animating={animating}
        duration={duration}
        loadDisplay={constrained ? active : Math.abs(at - index) <= 1}
        zoomRef={active ? zoomRef : undefined}
      />
    );
  });
}

function ChromeButton({
  label,
  onClick,
  children,
  active,
  wide,
  onIntent,
}: {
  /** You're about to press it. */
  onIntent?: () => void;
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  active?: boolean;
  wide?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      onPointerEnter={onIntent}
      onPointerDown={onIntent}
      className={cn(
        "inline-flex h-10 items-center justify-center gap-1.5 rounded-full text-ink transition-[transform,background-color] duration-200 ease-snap hover:bg-white/15 jiggly:active:scale-90",
        wide ? "px-3" : "w-10",
        active && "bg-white/15",
      )}
    >
      {children}
    </button>
  );
}

function NavArrow({
  side,
  visible,
  stageW,
  onClick,
  children,
}: {
  side: "left" | "right";
  visible: boolean;
  stageW?: number;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      data-no-gesture
      aria-label={side === "left" ? "Previous" : "Next"}
      onClick={onClick}
      className="viewer-bar absolute top-1/2 z-30 hidden size-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white transition-[opacity,background-color] duration-200 hover:bg-black/75 md:flex"
      style={{
        left: side === "left" ? 12 : (stageW ?? 0) - 60,
        opacity: visible ? 1 : 0,
        pointerEvents: visible ? "auto" : "none",
      }}
    >
      {children}
    </button>
  );
}

function Slide({
  item,
  active,
  order,
  place,
  x,
  y,
  turn,
  lift,
  width,
  top,
  height,
  animating,
  duration,
  loadDisplay,
  zoomRef,
}: {
  item: MediaItem;
  active: boolean;
  order: number;
  place: ReturnType<typeof inStack>;
  x: number;
  y: number;
  turn: number;
  lift: number;
  width: number;
  top: number;
  height: number;
  animating: boolean;
  duration: number;
  loadDisplay: boolean;
  zoomRef?: (node: HTMLDivElement | null) => void;
}) {
  const constrained = useConstrainedImages();
  const isVideo = item.mimeType.startsWith("video/");
  const [displayReady, setDisplayReady] = useState(() =>
    item.displayUrl ? decoded.has(item.displayUrl) : false,
  );
  const [failed, setFailed] = useState(0);
  const display = item.displayUrl;

  // biome-ignore lint/correctness/useExhaustiveDependencies: depends on source only
  useEffect(() => {
    if (!display || isVideo || !loadDisplay) return;
    if (decoded.has(display)) {
      setDisplayReady(true);
      return;
    }
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const image = new Image();
    image.decoding = "async";
    image.src = failed ? `${display}&r=${failed}` : display;
    image
      .decode()
      .then(() => {
        decoded.add(display);
        if (!cancelled) setDisplayReady(true);
      })
      .catch(() => {
        if (!cancelled && failed < 3) {
          retry = setTimeout(
            () => {
              if (!cancelled) setFailed((n) => n + 1);
            },
            500 * (failed + 1),
          );
        }
      });
    return () => {
      cancelled = true;
      clearTimeout(retry);
    };
  }, [display, failed, loadDisplay]);

  return (
    <div
      className="absolute left-0 flex items-center justify-center"
      style={{
        top,
        width,
        height,
        zIndex: order,
        opacity: place.on,
        transform: `translate3d(${x + place.x}px, ${y + place.y}px, 0) rotate(${turn + place.turn}deg) scale(${lift * place.size})`,
        transition: animating
          ? `transform ${duration}ms ${DROP}, opacity ${duration}ms`
          : "none",
        willChange: "transform",
      }}
    >
      {isVideo ? (
        active ? (
          <Clip
            key={item.id}
            src={`/media/${item.id}`}
            poster={item.thumbnailUrl ?? undefined}
            className="max-h-full max-w-full"
            data-no-gesture
          />
        ) : (
          <img
            src={item.thumbnailUrl ?? undefined}
            alt=""
            className="max-h-full max-w-full object-contain"
            draggable={false}
          />
        )
      ) : (
        <div ref={zoomRef} className="relative size-full">
          {!displayReady && item.blurDataURL ? (
            <img
              src={item.blurDataURL}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 size-full object-contain blur-md"
            />
          ) : null}
          {!displayReady && !item.thumbnailUrl && !item.blurDataURL ? (
            <div className="absolute inset-0 flex items-center justify-center">
              <LoadingSpinner size="xl" />
            </div>
          ) : null}
          {item.thumbnailUrl ? (
            <img
              src={
                (!constrained && item.thumbnailLargeUrl) ||
                item.thumbnailUrl ||
                undefined
              }
              alt=""
              draggable={false}
              className="absolute inset-0 size-full object-contain"
            />
          ) : null}
          {display && displayReady ? (
            <img
              src={failed ? `${display}&r=${failed}` : display}
              alt={item.caption || item.filename}
              draggable={false}
              className="absolute inset-0 size-full object-contain"
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
