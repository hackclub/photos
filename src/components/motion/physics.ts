/**
 * The table the photos lie on.
 *
 * Every photo and album is a body on springs. It has a home (where the layout
 * put it) and gets knocked away from it: by scrolling, by the cursor, by a
 * photo landing nearby, by the viewer opening. The springs bring it back.
 *
 * It writes one property, `transform`, on elements that have `data-arrive` or
 * `data-body`, for the ones on screen, and it sleeps when nothing moves.
 */

import { hooks, type Point, pace, view } from "./flights";
import { loose, plain, wobbly } from "./jiggle";

type Kick = { at: number; x: number; y: number; r: number; s: number };
type Body = {
  element: HTMLElement;
  /** Home, relative to the table. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Where it is and how fast it's moving: x, y, turn, size. */
  now: number[];
  speed: number[];
  kicks: Kick[];
  moving: boolean;
  /** The transform it has now. */
  shown: string;
};
type Table = {
  root: HTMLElement;
  bodies: Map<HTMLElement, Body>;
  /** How many pixels the thing you point at grows. */
  grow: number;
  /** The layout changed since we last looked. */
  stale: boolean;
  /** Where it is on screen, read once at the start of a frame. */
  left: number;
  top: number;
  width: number;
};

const STIFFNESS = 175;
const DAMPING = 16.5;
/** Off-screen bodies this far away aren't worth moving. */
const MARGIN = 90;

const tables = new Set<Table>();
const owners = new WeakMap<HTMLElement, Table>();
let frame = 0;
let before = 0;
let held: Body | null = null;
/** The viewer is open: photos have made way around this point. */
let parted: Point | null = null;
/** Pixels scrolled since the last frame. */
let pulled = 0;

const clamp = (value: number, low: number, high: number) =>
  value < low ? low : value > high ? high : value;

function wake() {
  if (frame || typeof window === "undefined") return;
  before = performance.now();
  frame = requestAnimationFrame(tick);
}

/** The layout changed: look again before the next move. Costs nothing now. */
export function lay(root: HTMLElement, grow: number) {
  for (const table of tables) {
    if (table.root === root) {
      table.stale = true;
      table.grow = grow;
      if (parted) wake();
      return;
    }
  }
  tables.add({
    root,
    bodies: new Map(),
    grow,
    stale: true,
    left: 0,
    top: 0,
    width: 0,
  });
  if (parted) wake();
}

/** Find everything on the table, and where the layout put it. */
function look(table: Table) {
  table.stale = false;
  const bodies = new Map<HTMLElement, Body>();
  for (const element of table.root.querySelectorAll<HTMLElement>(
    "[data-arrive], [data-body]",
  )) {
    let body = table.bodies.get(element);
    if (!body) {
      body = {
        element,
        x: 0,
        y: 0,
        w: 0,
        h: 0,
        now: [0, 0, 0, 1],
        speed: [0, 0, 0, 0],
        kicks: [],
        moving: false,
        shown: "",
      };
      owners.set(element, table);
    }
    const { style } = element;
    if (style.width && style.left) {
      // The photo wall says where it puts things; no need to ask the browser.
      body.x = Number.parseFloat(style.left);
      body.y = Number.parseFloat(style.top);
      body.w = Number.parseFloat(style.width);
      body.h = Number.parseFloat(style.height);
    } else {
      body.x = element.offsetLeft;
      body.y = element.offsetTop;
      body.w = element.offsetWidth;
      body.h = element.offsetHeight;
    }
    bodies.set(element, body);
  }
  if (held && table.bodies.has(held.element) && !bodies.has(held.element)) {
    held = null;
  }
  table.bodies = bodies;
}

/** All the reading a frame needs, before anything is written. */
function survey() {
  for (const table of tables) {
    if (table.stale) look(table);
    const box = table.root.getBoundingClientRect();
    table.left = box.left;
    table.top = box.top;
    table.width = box.width;
  }
}

function bodyOf(element: HTMLElement | null | undefined) {
  if (!element) return null;
  let table = owners.get(element);
  if (!table) {
    for (const candidate of tables) {
      if (candidate.stale && candidate.root.contains(element)) {
        look(candidate);
        table = candidate;
      }
    }
  } else if (table.stale) look(table);
  return table?.bodies.get(element) ?? null;
}

export function clear(root: HTMLElement) {
  for (const table of tables) if (table.root === root) tables.delete(table);
}

function rest(body: Body) {
  body.now[0] = body.now[1] = body.now[2] = 0;
  body.now[3] = 1;
  body.speed.fill(0);
  if (body.moving) {
    body.moving = false;
    body.shown = "";
    body.element.style.transform = "";
  }
}

/** One frame for one table. Writes only; `survey` did the reading. */
function step(table: Table, dt: number, time: number) {
  const { grow } = table;
  const pointed = held && table.bodies.get(held.element) === held ? held : null;
  const half = dt / 2;
  const pull = clamp(pulled, -110, 110);
  const margin = parted ? 0 : pace.light ? 30 : MARGIN;
  let awake = false;
  for (const body of table.bodies.values()) {
    const x = table.left + body.x + body.w / 2;
    const y = table.top + body.y + body.h / 2;
    if (y + body.h / 2 < -margin || y - body.h / 2 > view.h + margin) {
      if (body.kicks.length > 0) body.kicks.length = 0;
      if (body.moving) rest(body);
      continue;
    }
    const { now, speed } = body;
    if (pull !== 0) {
      // Rows hang on to each other by springs: what comes in last trails
      // furthest behind. They only ever stretch apart, never overlap.
      const edge = pull > 0 ? y / view.h : 1 - y / view.h;
      const trail = clamp(edge - 0.3, 0, 1.1);
      if (trail > 0) {
        const side = (body.x + body.w / 2) / (table.width || 1) - 0.5;
        const loose = 1 + 0.5 * Math.cos(side * 5 + body.y * 0.004);
        const limit = 105 * trail * loose;
        now[1] = clamp(now[1] + pull * trail * 0.42 * loose, -limit, limit);
        speed[2] += clamp(pull * trail * side * 1.5, -30, 30);
      }
    }
    let gx = 0;
    let gy = 0;
    let gr = 0;
    let gs = 1;
    if (parted) {
      // Everyone steps back from the photo that's coming forward.
      const dx = x - parted.x;
      const dy = y - parted.y;
      const far = Math.hypot(dx, dy) || 1;
      const push = 190 + 26000 / (far + 90);
      gx = (dx / far) * push;
      gy = (dy / far) * push;
      gr = clamp(dx / 60, -11, 11);
      gs = 0.84;
    } else if (pointed === body) {
      gs = 1 + clamp(grow / Math.max(body.w, body.h), 0, 0.16);
    } else if (pointed) {
      // Neighbours shuffle aside to make room for the one you point at.
      const dx = body.x + body.w / 2 - pointed.x - pointed.w / 2;
      const dy = body.y + body.h / 2 - pointed.y - pointed.h / 2;
      const gapX = Math.max(0, Math.abs(dx) - (body.w + pointed.w) / 2);
      const gapY = Math.max(0, Math.abs(dy) - (body.h + pointed.h) / 2);
      const near = Math.exp(-Math.hypot(gapX, gapY) / 130);
      if (near > 0.03) {
        const far = Math.hypot(dx, dy) || 1;
        const push = (grow || 18) * 0.62 * near;
        gx = (dx / far) * push;
        gy = (dy / far) * push;
        gr = clamp((dx * dy) / 60000, -1.4, 1.4) * near;
        gs = 1 - 0.045 * near;
      }
    }
    const { kicks } = body;
    if (kicks.length > 0) {
      awake = true;
      let kept = 0;
      for (const kick of kicks) {
        if (kick.at > time) kicks[kept++] = kick;
        else {
          speed[0] += kick.x;
          speed[1] += kick.y;
          speed[2] += kick.r;
          speed[3] += kick.s;
        }
      }
      kicks.length = kept;
    }
    let busy = false;
    for (let axis = 0; axis < 4; axis++) {
      const goal = axis === 0 ? gx : axis === 1 ? gy : axis === 2 ? gr : gs;
      // Sizes and angles are small numbers, pixels are big ones.
      const tiny = axis === 3 ? 0.0012 : axis === 2 ? 0.07 : 0.24;
      let at = now[axis];
      let v = speed[axis];
      if (Math.abs(at - goal) < tiny && Math.abs(v) < tiny * 12) {
        now[axis] = goal;
        speed[axis] = 0;
        continue;
      }
      busy = true;
      v += (-STIFFNESS * (at - goal) - DAMPING * v) * half;
      at += v * half;
      v += (-STIFFNESS * (at - goal) - DAMPING * v) * half;
      at += v * half;
      now[axis] = at;
      speed[axis] = v;
    }
    if (!busy) {
      if (gx === 0 && gy === 0 && gr === 0 && gs === 1) {
        if (body.moving) rest(body);
      } else if (!body.moving) awake = true;
      if (!body.moving) continue;
    } else awake = true;
    body.moving = true;
    const transform = `translate(${Math.round(now[0] * 5) / 5}px,${Math.round(now[1] * 5) / 5}px) rotate(${Math.round(now[2] * 50) / 50}deg) scale(${Math.round(now[3] * 1000) / 1000})`;
    // Nothing you could see changed: don't make the browser look at it.
    if (transform === body.shown) continue;
    body.shown = transform;
    body.element.style.transform = transform;
  }
  return awake;
}

function tick(time: number) {
  frame = 0;
  const gap = time - before;
  const dt = clamp(gap / 1000, 0.001, 0.034);
  before = time;
  survey();
  let awake = false;
  for (const table of tables) if (step(table, dt, time)) awake = true;
  pulled = 0;
  if (awake) {
    clock(gap);
    frame = requestAnimationFrame(tick);
  }
}

/** Too slow a machine for all of it? Then fewer things move, not worse ones. */
let slow = 0;
function clock(gap: number) {
  if (gap > 400 || gap < 2) return;
  slow = clamp(slow + (gap > 24 ? 1 : -0.25), 0, 24);
  if (slow > 14) pace.light = true;
  else if (slow === 0) pace.light = false;
}

// ----------------------------------------------------------- what hits it --

/** Something lands or is pressed here: a wave runs outwards through the photos. */
export function shock(at: Point, power = 1) {
  if (plain()) return;
  const now = performance.now();
  const knock = power * loose();
  survey();
  for (const table of tables) {
    for (const body of table.bodies.values()) {
      const y = table.top + body.y;
      if (y + body.h < 0 || y > view.h) continue;
      const dx = table.left + body.x + body.w / 2 - at.x;
      const dy = y + body.h / 2 - at.y;
      const far = Math.hypot(dx, dy);
      const force = 330 * knock * Math.exp(-far / 420);
      if (far < 8 || force < 14) continue;
      body.kicks.push({
        at: now + far / 2.6,
        x: (dx / far) * force,
        y: (dy / far) * force,
        r: clamp(dx / 90, -1, 1) * force * 0.09,
        s: -force * 0.0022,
      });
    }
  }
  wake();
}

/** One thing takes a hit, `delay` ms from now. */
export function nudge(element: HTMLElement, delay = 0, power = 1) {
  const body = bodyOf(element);
  if (!body || plain()) return;
  const knock = power * loose();
  body.kicks.push({
    at: performance.now() + delay,
    x: (Math.random() - 0.5) * 120 * knock,
    y: 190 * knock,
    r: (Math.random() - 0.5) * 70 * knock,
    s: -1.1 * knock,
  });
  wake();
}

/** The viewer opens at a point (photos make way) or closes (they come back). */
export function part(at: Point | null, returning?: HTMLElement | null) {
  if (plain()) {
    parted = null;
    return;
  }
  parted = at;
  if (at) held = null;
  if (!at && returning) {
    // The spot a photo flies back to has to be where it will really be.
    const body = bodyOf(returning);
    if (body) rest(body);
  }
  wake();
}

/** Listeners for the whole app. */
export function startTable() {
  if (plain()) return () => {};
  hooks.shock = shock;
  hooks.nudge = nudge;
  const mouse = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  let last = { x: 0, y: 0, at: 0 };
  let scrolled = window.scrollY;

  const point = (element: HTMLElement | null) => {
    const next = bodyOf(element);
    if (next === held) return false;
    held = next;
    wake();
    return true;
  };
  const onMove = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    const dt = Math.max(8, event.timeStamp - last.at);
    const vx = (event.clientX - last.x) / dt;
    const vy = (event.clientY - last.y) / dt;
    const fresh = dt < 120;
    last = { x: event.clientX, y: event.clientY, at: event.timeStamp };
    const element =
      (event.target as Element).closest?.<HTMLElement>("[data-arrive]") ?? null;
    if (point(element) && held && fresh) {
      // Run your hand across the prints and they get dragged along a little.
      const drag = loose();
      held.speed[0] += clamp(vx * 120, -260, 260) * drag;
      held.speed[1] += clamp(vy * 120, -260, 260) * drag;
      held.speed[2] += clamp(vx * 26, -50, 50) * drag;
    }
  };
  const onFocus = (event: FocusEvent) => {
    const element = event.target as HTMLElement;
    if (element.matches?.("[data-arrive]:focus-visible")) point(element);
  };
  const leave = () => point(null);

  const onScroll = () => {
    const { scrollY } = window;
    const by = scrollY - scrolled;
    scrolled = scrollY;
    if (
      by === 0 ||
      // Jumps, resizing and the viewer's own scrolling aren't a hand on the page.
      Math.abs(by) > view.h * 0.7 ||
      document.documentElement.dataset.resizing !== undefined ||
      document.body.style.overflow === "hidden"
    ) {
      return;
    }
    held = null;
    // Photos trailing behind your scroll is what makes people seasick.
    if (!wobbly()) return wake();
    // The next frame does the pulling, together with everything else.
    pulled += by;
    wake();
  };
  if (mouse) window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("focusin", onFocus);
  window.addEventListener("scroll", onScroll, { passive: true });
  document.documentElement.addEventListener("pointerleave", leave);
  return () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("focusin", onFocus);
    window.removeEventListener("scroll", onScroll);
    document.documentElement.removeEventListener("pointerleave", leave);
    cancelAnimationFrame(frame);
    frame = 0;
  };
}
