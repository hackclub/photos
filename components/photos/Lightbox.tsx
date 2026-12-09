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
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { getDownloadUrl } from "@/app/actions/media";
import { createShareLink } from "@/app/actions/sharing";
import { getMediaLikes, toggleMediaLike } from "@/app/actions/social";
import { useConstrainedImages } from "@/components/providers/ImageBudgetProvider";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { cn } from "@/lib/cn";
import type { MediaItem } from "@/types/media";
import { LightboxInfo, LightboxMenu } from "./LightboxInfo";
import { aspectOf, mediaDate } from "./layout";
import {
  createLightboxNavigation,
  visibleLightboxIndices,
} from "./lightbox-navigation";
import { createLightboxTransition } from "./lightbox-transition";
import { useLightboxRail } from "./useLightboxRail";

const TOP = 56;
const BOTTOM = 8;
const PANEL_W = 380;
const SLIDE_MS = 260;
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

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
  const [reducedMotion, setReducedMotion] = useState(false);
  const [viewport, setViewport] = useState({
    w: typeof window === "undefined" ? 1280 : window.innerWidth,
    h: typeof window === "undefined" ? 800 : window.innerHeight,
  });
  const [panelOpen, setPanelOpen] = useState(false);
  const [offset, setOffset] = useState(0);
  const [dragY, setDragY] = useState(0);
  const [animating, setAnimating] = useState(false);
  const [zoom, setZoom] = useState({ s: 1, x: 0, y: 0 });
  const [likes, setLikes] = useState<
    Record<string, { liked: boolean; count: number }>
  >({});
  const [toast, setToast] = useState<string | null>(null);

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
  const boxH = viewport.h - TOP - BOTTOM;
  const slideMs = reducedMotion ? 0 : SLIDE_MS;
  const position = useLightboxRail(index, currentId, reducedMotion);
  const resetGestures = useCallback(() => {
    pointers.current.clear();
    gesture.current.mode = "none";
    gesture.current.moved = false;
    lastTap.current = { t: 0, x: 0, y: 0 };
    setOffset(0);
    setDragY(0);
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

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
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

  const requestClose = useCallback(() => {
    const token = transition.begin("closing");
    if (token === null) return;
    resetGestures();
    resetZoom();
    setAnimating(false);
    setPhase("closing");
    setBackdrop(0);
    if (toastTimer.current !== null) clearTimeout(toastTimer.current);
    onGhost(null);
    transition.schedule(token, reducedMotion ? 0 : 200, onClose);
  }, [transition, resetGestures, resetZoom, onClose, onGhost, reducedMotion]);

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
      resetZoom();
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
        setPanelOpen((open) => !open);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [commit, requestClose, transition]);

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

  // like state
  const currentLike = item ? likes[item.id] : undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: fetch once per photo
  useEffect(() => {
    if (!item || likes[item.id]) return;
    let cancelled = false;
    void getMediaLikes(item.id).then((result) => {
      if (cancelled || !result.success) return;
      setLikes((prev) => ({
        ...prev,
        [item.id]: {
          liked: Boolean(result.hasLiked),
          count: result.likeCount ?? 0,
        },
      }));
    });
    return () => {
      cancelled = true;
    };
  }, [item?.id]);

  const toggleLike = async () => {
    if (!item || !viewer) {
      flashToast("Sign in to like photos");
      return;
    }
    const before = currentLike ?? { liked: false, count: item.likeCount ?? 0 };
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

  const slides = useMemo(
    () =>
      visibleLightboxIndices(position, index, items.length).map(
        (slideIndex) => ({ slideIndex, item: items[slideIndex] }),
      ),
    [items, index, position],
  );

  if (!item || typeof document === "undefined") return null;

  const like = currentLike ?? { liked: false, count: item.likeCount ?? 0 };
  const chromeVisible = phase === "open" && zoom.s === 1 && dragY === 0;
  const date = mediaDate(item);
  const subtitle = [
    item.event?.name,
    new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    }).format(date),
  ]
    .filter(Boolean)
    .join(" · ");

  return createPortal(
    <div
      className="fixed inset-0 z-[100] select-none motion-reduce:[&_*]:!transition-none"
      role="dialog"
      aria-modal="true"
      aria-label={item.caption || item.filename}
    >
      <div
        className="absolute inset-0 bg-black"
        style={{
          opacity: backdrop,
          transition: dragY || reducedMotion ? "none" : `opacity 200ms ${EASE}`,
        }}
      />

      {/* stage */}
      <div
        className="absolute inset-y-0 left-0 touch-none overflow-hidden"
        style={{
          width: stageW,
          transition: `width ${slideMs}ms ${EASE}`,
          cursor: zoom.s > 1 ? "grab" : "default",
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
        {slides.map(({ slideIndex, item: slideItem }) => (
          <Slide
            key={slideItem.id}
            item={slideItem}
            active={slideIndex === index}
            x={(slideIndex - position) * stageW + offset}
            y={slideIndex === index ? dragY : 0}
            width={stageW}
            top={TOP}
            height={boxH}
            hidden={phase !== "open"}
            animating={animating}
            duration={slideMs}
            loadDisplay={
              constrained
                ? slideIndex === index
                : Math.abs(slideIndex - index) <= 1
            }
            zoom={slideIndex === index ? zoom : undefined}
          />
        ))}
      </div>

      {/* top bar */}
      <div
        data-no-gesture
        className="absolute left-0 top-0 z-30 flex h-14 items-center gap-1 px-2 text-white transition-opacity duration-200 sm:px-3"
        style={{
          width: stageW,
          opacity: chromeVisible ? 1 : 0,
          pointerEvents: chromeVisible ? "auto" : "none",
        }}
      >
        <ChromeButton label="Close" onClick={() => void requestClose()}>
          <IconX size={22} stroke={1.75} />
        </ChromeButton>
        <div className="ml-1 min-w-0 flex-1">
          <p className="truncate text-sm font-medium">
            {item.caption || item.event?.name || item.filename}
          </p>
          {item.caption ? (
            <p className="truncate text-xs text-white/60">{subtitle}</p>
          ) : (
            <p className="truncate text-xs text-white/60">
              {new Intl.DateTimeFormat("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
                timeZone: "UTC",
              }).format(date)}
            </p>
          )}
        </div>
        <ChromeButton
          label={like.liked ? "Unlike" : "Like"}
          onClick={toggleLike}
          wide={like.count > 0}
        >
          {like.liked ? (
            <IconHeartFilled size={21} className="text-accent" />
          ) : (
            <IconHeart size={21} stroke={1.75} />
          )}
          {like.count > 0 ? (
            <span className="text-[13px] tabular-nums">{like.count}</span>
          ) : null}
        </ChromeButton>
        <ChromeButton label="Share link" onClick={share}>
          <IconShare3 size={21} stroke={1.75} />
        </ChromeButton>
        <ChromeButton label="Download" onClick={download}>
          <IconDownload size={21} stroke={1.75} />
        </ChromeButton>
        <ChromeButton
          label="Info"
          active={panelOpen}
          onClick={() => setPanelOpen((open) => !open)}
        >
          <IconInfoCircle size={21} stroke={1.75} />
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
          <IconChevronLeft size={26} stroke={1.75} />
        </NavArrow>
      ) : null}
      {index < items.length - 1 ? (
        <NavArrow
          side="right"
          visible={chromeVisible}
          stageW={stageW}
          onClick={() => commit(1)}
        >
          <IconChevronRight size={26} stroke={1.75} />
        </NavArrow>
      ) : null}

      {/* info panel */}
      <aside
        data-no-gesture
        aria-hidden={!panelOpen}
        className={cn(
          "absolute z-40 overflow-y-auto bg-surface text-ink",
          isMobile
            ? "inset-x-0 bottom-0 max-h-[78dvh] rounded-t-2xl border-t border-line"
            : "inset-y-0 right-0 border-l border-line",
        )}
        style={{
          width: isMobile ? undefined : PANEL_W,
          transform: panelOpen
            ? "none"
            : isMobile
              ? "translateY(100%)"
              : `translateX(${PANEL_W}px)`,
          transition: `transform ${slideMs}ms ${EASE}`,
          visibility: panelOpen ? "visible" : "hidden",
        }}
      >
        {panelOpen ? (
          <LightboxInfo
            key={item.id}
            item={item}
            viewer={viewer}
            onClose={() => setPanelOpen(false)}
            onPatched={(patch) => onPatched(item.id, patch)}
          />
        ) : null}
      </aside>

      {toast ? (
        <div className="pointer-events-none absolute bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-raised px-4 py-2 text-sm text-ink shadow-lg">
          {toast}
        </div>
      ) : null}
    </div>,
    document.body,
  );
}

function ChromeButton({
  label,
  onClick,
  children,
  active,
  wide,
}: {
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
      className={cn(
        "inline-flex h-10 items-center justify-center gap-1.5 rounded-full text-white/90 transition-colors hover:bg-white/12 hover:text-white",
        wide ? "px-3" : "w-10",
        active && "bg-white/15 text-white",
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
      className="absolute top-1/2 z-30 hidden size-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white transition-opacity hover:bg-black/70 md:flex"
      style={{
        left: side === "left" ? 12 : (stageW ?? 0) - 56,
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
  x,
  y,
  width,
  top,
  height,
  hidden,
  animating,
  duration,
  loadDisplay,
  zoom,
}: {
  item: MediaItem;
  active: boolean;
  x: number;
  y: number;
  width: number;
  top: number;
  height: number;
  hidden: boolean;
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
        transform: `translate3d(${x}px, ${y}px, 0)`,
        transition: animating ? `transform ${duration}ms ${EASE}` : "none",
        visibility: hidden && active ? "hidden" : "visible",
        willChange: "transform",
      }}
    >
      {isVideo ? (
        active ? (
          // biome-ignore lint/a11y/useMediaCaption: user uploads have no captions
          <video
            key={item.id}
            src={`/media/${item.id}`}
            poster={item.thumbnailUrl ?? undefined}
            className="max-h-full max-w-full"
            controls
            autoPlay
            playsInline
            loop
            data-no-gesture
          />
        ) : (
          // biome-ignore lint/performance/noImgElement: plain image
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
            // biome-ignore lint/performance/noImgElement: plain image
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
            // biome-ignore lint/performance/noImgElement: plain image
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
