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
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { getDownloadUrl } from "@/app/actions/media";
import { createShareLink } from "@/app/actions/sharing";
import { toggleMediaLike } from "@/app/actions/social";
import { part, shock } from "@/components/motion/physics";
import { useStill } from "@/components/motion/useStill";
import { useConstrainedImages } from "@/components/providers/ImageBudgetProvider";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { cn } from "@/lib/cn";
import type { MediaItem } from "@/types/media";
import { Clip } from "./Clip";
import { LightboxMenu } from "./LightboxMenu";
import { aspectOf, mediaDate } from "./layout";
import {
  createLightboxNavigation,
  visibleLightboxIndices,
} from "./lightbox-navigation";
import { createLightboxTransition } from "./lightbox-transition";
import { PhotoInfoPanel } from "./PhotoInfoPanel";
import { loadPhotoInfo } from "./photo-info";
import { useLightboxRail } from "./useLightboxRail";

const TOP = 56;
const BOTTOM = 8;
const PANEL_W = 380;
/** How much of a phone the info sheet takes. The photo gets the rest. */
const SHEET = 0.64;
const SLIDE_MS = 340;
const CLOSE_MS = 300;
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
  /** Opened from the keyboard, so nothing animates in. */
  openedByKey?: boolean;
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
  openedByKey = false,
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
  /** What you do from the keyboard happens at once; only pointers get motion. */
  const [keyed, setKeyed] = useState(openedByKey);
  const still = reducedMotion || keyed;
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
  const [zoom, setZoom] = useState({ s: 1, x: 0, y: 0 });
  const [likes, setLikes] = useState<
    Record<string, { liked: boolean; count: number }>
  >({});
  const [toast, setToast] = useState<string | null>(null);
  /** Nothing but the photo once the mouse has been still for a moment. */
  const [idle, setIdle] = useState(false);
  const stage = useRef<HTMLDivElement | null>(null);
  const entered = useRef(false);

  const [transition] = useState(createLightboxTransition);
  const [navigation] = useState(() => createLightboxNavigation(currentId));
  const ghostCallback = useRef(onGhost);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef({
    mode: "none" as "none" | "swipe" | "close" | "pan" | "pinch",
    startX: 0,
    startY: 0,
    startT: 0,
    lastX: 0,
    lastT: 0,
    vx: 0,
    startDist: 0,
    startScale: 1,
    startZoom: { s: 1, x: 0, y: 0 },
    startMid: { x: 0, y: 0 },
    moved: false,
  });
  const lastTap = useRef({ t: 0, x: 0, y: 0 });

  const isMobile = viewport.w < 900;
  const stageW = panelOpen && !isMobile ? viewport.w - PANEL_W : viewport.w;
  const sheetH = isMobile ? Math.round(viewport.h * SHEET) : 0;
  const boxH = viewport.h - TOP - BOTTOM - (panelOpen ? sheetH : 0);
  const slideMs = reducedMotion ? 0 : SLIDE_MS;
  /** Closing the photo sends the details away with it. */
  const panelShown = panelOpen && phase === "open";
  const panelMs = still ? 0 : phase === "open" ? SLIDE_MS : CLOSE_MS;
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
    if (openedByKey || entered.current || !origin || !stage.current) return;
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
  const lastFit = useRef({ open: panelOpen, fit: fitted });
  useLayoutEffect(() => {
    const before = lastFit.current;
    lastFit.current = { open: panelOpen, fit: fitted };
    if (before.open === panelOpen || !before.fit || still) return;
    const { x, y, w, h } = before.fit;
    stage.current?.animate(
      [
        { transform: rectToStage(new DOMRect(x, y, w, h)) },
        { transform: "none" },
      ],
      { duration: SLIDE_MS, easing: EASE },
    );
  });
  const togglePanel = useCallback((open?: boolean, byKey = false) => {
    setKeyed(byKey);
    setZoom({ s: 1, x: 0, y: 0 });
    setPanelOpen((now) => open ?? !now);
  }, []);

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
    if (openedByKey) return;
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
  const resetZoom = useCallback(() => setZoom({ s: 1, x: 0, y: 0 }), []);

  useLayoutEffect(() => {
    resetZoom();
    resetGestures();
    setAnimating(false);
    navigation.sync(currentId);
    transition.reset();
  }, [currentId, resetZoom, resetGestures, transition, navigation]);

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

  const requestClose = useCallback(
    (byKey = false) => {
      const token = transition.begin("closing");
      if (token === null) return;
      // Let go, and it carries on from your hand to its place on the wall.
      const hand =
        dragY || held.x
          ? `translate(${held.x}px, ${dragY}px) rotate(${held.turn}deg) scale(${inHand(held.x, dragY)})`
          : "none";
      resetGestures();
      resetZoom();
      setAnimating(false);
      setPhase("closing");
      setBackdrop(0);
      setKeyed(byKey);
      if (toastTimer.current !== null) clearTimeout(toastTimer.current);
      onGhost(null);
      const thumb = getThumb(currentId);
      part(null, thumb, byKey);
      const rect = thumb?.getBoundingClientRect();
      const onScreen =
        rect &&
        rect.width > 0 &&
        rect.bottom > 0 &&
        rect.top < window.innerHeight;
      let flight: Animation | undefined;
      if (!reducedMotion && !byKey) {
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
        if (!byKey && rect && onScreen) {
          shock(
            { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
            0.9,
          );
        }
      };
      // When it has really landed. A clock would cut it short on a slow phone,
      // so that's only there in case the browser never says so.
      if (flight) flight.onfinish = land;
      transition.schedule(token, flight ? CLOSE_MS + 700 : 0, land);
    },
    [
      transition,
      resetGestures,
      resetZoom,
      onClose,
      onGhost,
      reducedMotion,
      getThumb,
      currentId,
      rectToStage,
      dragY,
      held,
    ],
  );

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
    (delta: number, byKey = false) => {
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
      resetZoom();
      setKeyed(byKey);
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
      resetZoom,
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

  const likeRef = useRef<(byKey: boolean) => void>(() => {});
  // keyboard
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("input, textarea, [contenteditable=true]")) return;
      if (["Escape", "ArrowRight", "ArrowLeft"].includes(event.key))
        event.preventDefault();
      if (event.key === "Escape") void requestClose(true);
      else if (event.key === "ArrowRight") commit(1, true);
      else if (event.key === "ArrowLeft") commit(-1, true);
      else if (
        event.key === "i" &&
        !event.repeat &&
        transition.phase === "open"
      )
        togglePanel(undefined, true);
      else if (event.key === "l" && !event.repeat && !event.metaKey)
        likeRef.current(true);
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

  const toggleLike = async (byKey = false) => {
    if (!item || !viewer) {
      flashToast("Sign in to like photos");
      return;
    }
    const before = currentLike ?? { liked: false, count: item.likeCount ?? 0 };
    setKeyed(byKey);
    if (!before.liked && !reducedMotion && !byKey) {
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
    likeRef.current = (byKey) => void toggleLike(byKey);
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
  const clampPan = useCallback(
    (s: number, x: number, y: number) => {
      if (!item) return { s, x, y };
      const fitted = fitRect(trueAspect(item), {
        x: 0,
        y: 0,
        w: stageW,
        h: boxH,
      });
      const maxX = Math.max(0, (fitted.w * s - stageW) / 2);
      const maxY = Math.max(0, (fitted.h * s - boxH) / 2);
      return {
        s,
        x: Math.min(maxX, Math.max(-maxX, x)),
        y: Math.min(maxY, Math.max(-maxY, y)),
      };
    },
    [item, stageW, boxH],
  );

  const zoomAt = useCallback(
    (nextScale: number, clientX: number, clientY: number, base = zoom) => {
      const s = Math.min(6, Math.max(1, nextScale));
      if (s === 1) {
        setZoom({ s: 1, x: 0, y: 0 });
        return;
      }
      // point relative to the stage centre
      const px = clientX - stageW / 2;
      const py = clientY - (TOP + boxH / 2);
      const ratio = s / base.s;
      setZoom(
        clampPan(s, px - (px - base.x) * ratio, py - (py - base.y) * ratio),
      );
    },
    [zoom, stageW, boxH, clampPan],
  );

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("[data-no-gesture]")) return;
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
    const now = performance.now();
    if (pointers.current.size === 1) {
      g.mode = "none";
      g.startX = g.lastX = event.clientX;
      g.startY = event.clientY;
      g.startT = g.lastT = now;
      g.vx = 0;
      g.moved = false;
      g.startZoom = zoom;
    } else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      g.mode = "pinch";
      g.startDist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      g.startScale = zoom.s;
      g.startZoom = zoom;
      g.startMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      setOffset(0);
      setDragY(0);
    }
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (transition.phase !== "open") return;
    const tracked = pointers.current.get(event.pointerId);
    if (!tracked) return;
    tracked.x = event.clientX;
    tracked.y = event.clientY;
    const g = gesture.current;
    const now = performance.now();

    if (g.mode === "pinch" && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const s = Math.min(6, Math.max(1, g.startScale * (dist / g.startDist)));
      const ratio = s / g.startZoom.s;
      const px = g.startMid.x - stageW / 2;
      const py = g.startMid.y - (TOP + boxH / 2);
      setZoom(
        clampPan(
          s,
          px - (px - g.startZoom.x) * ratio + (mid.x - g.startMid.x),
          py - (py - g.startZoom.y) * ratio + (mid.y - g.startMid.y),
        ),
      );
      return;
    }

    const dx = event.clientX - g.startX;
    const dy = event.clientY - g.startY;
    const dt = Math.max(1, now - g.lastT);
    g.vx = (event.clientX - g.lastX) / dt;
    g.lastX = event.clientX;
    g.lastT = now;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) g.moved = true;

    if (zoom.s > 1) {
      if (g.mode === "none" && g.moved) g.mode = "pan";
      if (g.mode === "pan") {
        setZoom(clampPan(zoom.s, g.startZoom.x + dx, g.startZoom.y + dy));
      }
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
    if (pointers.current.size > 0) return;
    const dx = event.clientX - g.startX;
    const dy = event.clientY - g.startY;
    const dt = Math.max(1, performance.now() - g.startT);

    if (g.mode === "swipe") {
      const fast = Math.abs(dx) / dt > 0.45;
      if ((Math.abs(dx) > stageW * 0.22 || fast) && dx !== 0) {
        commit(dx < 0 ? 1 : -1);
      } else {
        settle();
      }
    } else if (g.mode === "close") {
      if (Math.abs(dy) > 110 || Math.abs(dy) / dt > 0.6) {
        requestClose();
      } else {
        settle();
      }
    } else if (g.mode === "pinch") {
      if (zoom.s < 1.05) resetZoom();
    } else if (!g.moved && event.pointerType !== "mouse") {
      const now = performance.now();
      const tap = lastTap.current;
      if (
        now - tap.t < 300 &&
        Math.hypot(event.clientX - tap.x, event.clientY - tap.y) < 30
      ) {
        zoomAt(zoom.s > 1 ? 1 : 2.5, event.clientX, event.clientY);
        lastTap.current = { t: 0, x: 0, y: 0 };
      } else {
        lastTap.current = { t: now, x: event.clientX, y: event.clientY };
      }
    }
    g.mode = "none";
  };

  // Cancellation is not a release: never navigate, close or double-tap.
  const onPointerCancel = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    resetGestures();
    if (transition.phase === "open") settle();
  };

  const onWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("[data-no-gesture]")) return;
    if (
      !item ||
      item.mimeType.startsWith("video/") ||
      transition.phase !== "open"
    )
      return;
    const factor = Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0025));
    zoomAt(zoom.s * factor, event.clientX, event.clientY);
  };

  if (!item || typeof document === "undefined") return null;

  const like = currentLike ?? { liked: false, count: item.likeCount ?? 0 };
  const chromeVisible =
    phase === "open" && zoom.s === 1 && dragY === 0 && (!idle || panelOpen);
  const date = mediaDate(item);
  const day = dayFormat.format(date);
  const subtitle = [item.event?.name, day].filter(Boolean).join(" · ");

  return createPortal(
    <div
      className="fixed inset-0 z-[100] select-none motion-reduce:[&_*]:!transition-none"
      role="dialog"
      aria-modal="true"
      aria-label={item.caption || item.filename}
      data-instant={openedByKey || undefined}
    >
      <div
        className={cn("absolute inset-0", !openedByKey && "scrim slow")}
        style={{
          backgroundColor: "#000",
          opacity: backdrop,
          transition: dragY || still ? "none" : `opacity 260ms ${EASE}`,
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
          cursor: zoom.s > 1 ? "grab" : idle && !panelOpen ? "none" : "default",
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onLostPointerCapture={onPointerCancel}
        onWheel={onWheel}
        onDoubleClick={(event) => {
          if ((event.target as HTMLElement).closest("[data-no-gesture]"))
            return;
          if (item.mimeType.startsWith("video/")) return;
          if (transition.phase !== "open") return;
          zoomAt(zoom.s > 1 ? 1 : 2.5, event.clientX, event.clientY);
        }}
      >
        <Slides
          items={items}
          index={index}
          currentId={currentId}
          alone={phase === "closing"}
          reducedMotion={still}
          constrained={constrained}
          offset={offset}
          held={held}
          dragY={dragY}
          zoom={zoom}
          width={stageW}
          height={boxH}
          animating={animating}
          duration={slideMs}
        />
      </div>

      {/* top bar */}
      <div
        data-no-gesture
        className="viewer-bar absolute left-0 top-0 z-30 flex h-14 items-center gap-1 px-2 text-white transition-opacity duration-200 sm:px-3"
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
          onClick={() => void toggleLike()}
          wide={like.count > 0}
        >
          {like.liked ? (
            <span className={keyed ? undefined : "heart-pop"}>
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
          "absolute z-40 select-text bg-surface text-ink",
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
  zoom,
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
  zoom: { s: number; x: number; y: number };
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
        zoom={active ? zoom : undefined}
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
        "inline-flex h-10 items-center justify-center gap-1.5 rounded-full text-ink transition-[transform,background-color] duration-200 ease-snap hover:bg-white/15 motion-safe:active:scale-90",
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
  zoom,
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
  zoom?: { s: number; x: number; y: number };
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

  const transform = zoom
    ? `translate3d(${zoom.x}px, ${zoom.y}px, 0) scale(${zoom.s})`
    : undefined;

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
        <div
          className="relative size-full"
          style={{
            transform,
            transformOrigin: "center",
            transition: "none",
          }}
        >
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
