export type Point = { x: number; y: number };
export type Zoom = { s: number; x: number; y: number };
/** How big the photo is at rest, the room it has, and where its middle is. */
export type Frame = {
  w: number;
  h: number;
  boxW: number;
  boxH: number;
  cx: number;
  cy: number;
};
type Wheel = Pick<
  WheelEvent,
  | "deltaX"
  | "deltaY"
  | "deltaMode"
  | "ctrlKey"
  | "clientX"
  | "clientY"
  | "timeStamp"
> & { wheelDeltaY?: number };

export const MAX_ZOOM = 6;
const REST: Zoom = { s: 1, x: 0, y: 0 };
/** Anything closer to 1 than this was meant to be 1. */
const SNAP = 1.05;
/** How much still gets through past a limit. */
const GIVE = 0.35;
const PULL = 0.55;
/** How long a flicked photo keeps going. */
const COAST_MS = 300;
/** A trackpad never says you let go. This much silence means you did. */
const SILENCE_MS = 130;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

// ---- past the limits -------------------------------------------------------
// Each has its inverse, so grabbing a stretched photo doesn't make it jump.

const stretchScale = (raw: number) =>
  raw < 1
    ? raw ** GIVE
    : raw > MAX_ZOOM
      ? MAX_ZOOM * (raw / MAX_ZOOM) ** GIVE
      : raw;
const loosenScale = (s: number) =>
  s < 1
    ? s ** (1 / GIVE)
    : s > MAX_ZOOM
      ? MAX_ZOOM * (s / MAX_ZOOM) ** (1 / GIVE)
      : s;

function stretchPan(raw: number, limit: number, size: number) {
  const over = Math.abs(raw) - limit;
  if (over <= 0) return raw;
  return Math.sign(raw) * (limit + size * (1 - 1 / ((over * PULL) / size + 1)));
}
function loosenPan(shown: number, limit: number, size: number) {
  const over = Math.min(Math.abs(shown) - limit, size * 0.95);
  if (over <= 0) return shown;
  return (
    Math.sign(shown) * (limit + (size / PULL) * (1 / (1 - over / size) - 1))
  );
}

/** How far it can be moved each way before you'd see past its edge. */
const room = (s: number, frame: Frame): Point => ({
  x: Math.max(0, (frame.w * s - frame.boxW) / 2),
  y: Math.max(0, (frame.h * s - frame.boxH) / 2),
});

function inside(zoom: Zoom, frame: Frame): Zoom {
  const limit = room(zoom.s, frame);
  return {
    s: zoom.s,
    x: clamp(zoom.x, -limit.x, limit.x),
    y: clamp(zoom.y, -limit.y, limit.y),
  };
}

/** Resized, with whatever is at `at` staying exactly there. */
function about(from: Zoom, s: number, at: Point): Zoom {
  const ratio = s / from.s;
  return {
    s,
    x: at.x - (at.x - from.x) * ratio,
    y: at.y - (at.y - from.y) * ratio,
  };
}

/**
 * Zooming and moving one photo. It writes to the element itself: a pinch is a
 * hundred events a second, and none of them should draw the viewer again.
 */
export function createLightboxZoom() {
  let node: HTMLElement | null = null;
  let frame: Frame = { w: 1, h: 1, boxW: 1, boxH: 1, cx: 0, cy: 0 };
  let calm = false;
  let now = REST;
  /** Where it's going. The same as `now` while you hold it. */
  let target = REST;
  let told = false;
  let tell: (zoomed: boolean) => void = () => {};

  let tick = 0;
  let sharpen: ReturnType<typeof setTimeout> | undefined;
  let silence: ReturnType<typeof setTimeout> | undefined;

  let held: { from: Zoom; raw: number; mid: Point; spread: number } | null =
    null;
  let trail: (Point & { t: number })[] = [];
  let lastMid: Point = { x: 0, y: 0 };
  /** A trackpad pinch that's going on: the scale before it is stretched. */
  let squeezed: number | null = null;
  let lastWheel = Number.NEGATIVE_INFINITY;
  let clicky = false;

  const zoomed = () => target.s > 1.01;
  const toCentre = (x: number, y: number): Point => ({
    x: x - frame.cx,
    y: y - frame.cy,
  });

  function announce() {
    if (told === zoomed()) return;
    told = zoomed();
    tell(told);
  }

  function paint() {
    if (!node) return;
    node.style.transform =
      now.s === 1 && !now.x && !now.y
        ? ""
        : `translate(${now.x}px, ${now.y}px) scale(${now.s})`;
    // Its own layer while it moves. Without one it's drawn again at its real
    // size, so it's only sharp once this is gone.
    node.style.willChange = "transform";
    clearTimeout(sharpen);
    const moving = node;
    sharpen = setTimeout(() => {
      moving.style.willChange = "";
    }, 180);
  }

  function halt() {
    cancelAnimationFrame(tick);
    tick = 0;
  }

  function put(next: Zoom) {
    halt();
    now = target = next;
    paint();
    announce();
  }

  function run(to: Zoom, at: (ms: number) => Zoom | null) {
    halt();
    target = to;
    announce();
    if (calm) {
      put(to);
      return;
    }
    const start = performance.now();
    const step = (time: number) => {
      const next = at(Math.max(0, time - start));
      now = next ?? to;
      tick = next ? requestAnimationFrame(step) : 0;
      paint();
    };
    tick = requestAnimationFrame(step);
  }

  /** All three together, which keeps the point you zoomed at where it is. */
  function glide(to: Zoom, left: (ms: number) => number) {
    const from = now;
    if (
      Math.abs(from.s - to.s) < 0.001 &&
      Math.hypot(from.x - to.x, from.y - to.y) < 0.5
    ) {
      put(to);
      return;
    }
    run(to, (ms) => {
      const k = left(ms);
      if (k < 0.001) return null;
      return {
        s: to.s + (from.s - to.s) * k,
        x: to.x + (from.x - to.x) * k,
        y: to.y + (from.y - to.y) * k,
      };
    });
  }
  const softly = (ms: number) => (1 + ms / 42) * Math.exp(-ms / 42);
  const atOnce = (ms: number) => Math.exp(-ms / 65);

  function settle(at: Point = lastMid) {
    clearTimeout(silence);
    held = null;
    squeezed = null;
    if (now.s < SNAP) glide(REST, softly);
    else
      glide(inside(about(now, Math.min(now.s, MAX_ZOOM), at), frame), softly);
  }

  /** Carries on at the speed it was going, and stops at its edge. */
  function coast(vx: number, vy: number) {
    const from = now;
    const to = inside(
      { s: from.s, x: from.x + vx * COAST_MS, y: from.y + vy * COAST_MS },
      frame,
    );
    const time = (distance: number, speed: number) =>
      distance * speed > 0 ? clamp(distance / speed, 40, COAST_MS) : 90;
    const tx = time(to.x - from.x, vx);
    const ty = time(to.y - from.y, vy);
    run(to, (ms) => {
      const x = (from.x - to.x) * Math.exp(-ms / tx);
      const y = (from.y - to.y) * Math.exp(-ms / ty);
      if (Math.hypot(x, y) < 0.3) return null;
      return { s: to.s, x: to.x + x, y: to.y + y };
    });
  }

  function middle(fingers: Point[]) {
    const [a, b = a] = fingers;
    return {
      mid: toCentre((a.x + b.x) / 2, (a.y + b.y) / 2),
      spread: Math.hypot(a.x - b.x, a.y - b.y) || 1,
    };
  }

  /** One finger moves it, two also resize it. Call again when that changes. */
  function grab(fingers: Point[]) {
    clearTimeout(silence);
    halt();
    squeezed = null;
    target = now;
    announce();
    const limit = room(now.s, frame);
    const { mid, spread } = middle(fingers);
    held = {
      from: {
        s: now.s,
        x: loosenPan(now.x, limit.x, frame.boxW),
        y: loosenPan(now.y, limit.y, frame.boxH),
      },
      raw: loosenScale(now.s),
      mid,
      spread,
    };
    lastMid = mid;
    trail = [];
  }

  function drag(fingers: Point[], time: number) {
    if (!held) return;
    const { mid, spread } = middle(fingers);
    const s =
      fingers.length > 1
        ? stretchScale(clamp((held.raw * spread) / held.spread, 0.2, 40))
        : held.from.s;
    const next = about(held.from, s, held.mid);
    const limit = room(s, frame);
    put({
      s,
      x: stretchPan(next.x + mid.x - held.mid.x, limit.x, frame.boxW),
      y: stretchPan(next.y + mid.y - held.mid.y, limit.y, frame.boxH),
    });
    lastMid = mid;
    trail.push({ ...mid, t: time });
    while (trail.length > 2 && time - trail[0].t > 100) trail.shift();
  }

  function drop(time: number) {
    const first = trail[0];
    const last = trail.at(-1);
    held = null;
    // Too short is a finger leaving a pinch, and too old is one that stopped.
    if (
      !first ||
      !last ||
      last.t - first.t < 30 ||
      time - last.t > 60 ||
      now.s < SNAP ||
      now.s > MAX_ZOOM
    ) {
      settle();
      return;
    }
    const span = last.t - first.t;
    coast((last.x - first.x) / span, (last.y - first.y) / span);
  }

  /** A pinch on a trackpad, one small step of it. */
  function squeeze(factor: number, clientX: number, clientY: number) {
    const at = toCentre(clientX, clientY);
    squeezed = clamp((squeezed ?? loosenScale(now.s)) * factor, 0.3, 14);
    put(inside(about(now, stretchScale(squeezed), at), frame));
    clearTimeout(silence);
    silence = setTimeout(() => settle(at), SILENCE_MS);
  }

  function wheel(event: Wheel) {
    const unit =
      event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? frame.boxH : 1;
    const dx = event.deltaX * unit;
    const dy = event.deltaY * unit;
    const ticks = (event.wheelDeltaY ?? 0) / 120;
    // A mouse wheel goes in clicks. Decided once, at the start of a scroll.
    if (event.timeStamp - lastWheel > 200) {
      clicky = event.ctrlKey
        ? // Chrome calls every trackpad pinch one click, so go by its size.
          Math.abs(dy) >= 50
        : !dx && (event.deltaMode === 1 || (ticks !== 0 && ticks % 1 === 0));
    }
    lastWheel = event.timeStamp;

    if (clicky) {
      if (!dy) return;
      clearTimeout(silence);
      squeezed = null;
      const clicks = clamp(Math.round(Math.abs(ticks)), 1, 3);
      const s = clamp(
        target.s * 1.25 ** (-Math.sign(dy) * clicks),
        1,
        MAX_ZOOM,
      );
      const at = toCentre(event.clientX, event.clientY);
      glide(s < SNAP ? REST : inside(about(now, s, at), frame), atOnce);
    } else if (event.ctrlKey) {
      squeeze(
        Math.exp(-clamp(dy, -50, 50) * 0.01),
        event.clientX,
        event.clientY,
      );
    } else if (zoomed()) {
      if (squeezed !== null) {
        // Straight from a pinch into moving it, unless it still has to go back.
        if (now.s < SNAP || now.s > MAX_ZOOM) return;
        clearTimeout(silence);
        squeezed = null;
      }
      put(inside({ s: now.s, x: now.x - dx, y: now.y - dy }, frame));
    }
  }

  /** Right up close where you tapped, or all the way back out. */
  function toggle(clientX: number, clientY: number) {
    held = null;
    if (zoomed()) {
      glide(REST, softly);
      return;
    }
    // At least enough to fill the screen.
    const fill = Math.max(frame.boxW / frame.w, frame.boxH / frame.h);
    const s = clamp(fill, 2.5, 4);
    glide(inside(about(now, s, toCentre(clientX, clientY)), frame), softly);
  }

  function reset() {
    clearTimeout(silence);
    held = null;
    squeezed = null;
    put(REST);
  }

  return {
    /** The photo on top. The one before it goes back to normal. */
    attach(next: HTMLElement | null) {
      if (next === node) return;
      reset();
      clearTimeout(sharpen);
      if (node) node.style.willChange = "";
      node = next;
    },
    fit(next: Frame, still: boolean) {
      frame = next;
      calm = still;
      if (zoomed() && !held) put(inside(now, frame));
    },
    listen(listener: (zoomed: boolean) => void) {
      tell = listener;
    },
    get now() {
      return now;
    },
    get zoomed() {
      return zoomed();
    },
    grab,
    drag,
    drop,
    settle,
    squeeze,
    wheel,
    toggle,
    reset,
  };
}
