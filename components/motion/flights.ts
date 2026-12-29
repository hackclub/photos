/**
 * Photos are objects here, not pictures of a page, and there is only one set of
 * them. When you go somewhere, a photo that is also on the next page flies to
 * its new spot. One that isn't goes home: into its album's pile, onto its place
 * on the map, or off the table. What's new comes out of the pile it lives in.
 * Sorting, resizing, filtering and deleting work the same way.
 *
 * Nothing waits for it. The new page is there and clickable from the first
 * frame; leftovers from the old one are copies on a layer that ignores input.
 *
 * Markup:
 *  - data-fly="photo:<id>" / "name:<href>"  the same thing on two pages
 *  - data-arrive="<key>"                    one tile or card
 *  - data-home="<href>"                     the album a tile belongs to
 */

import { loose, plain, still, wobbly } from "./jiggle";

type Spot = {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Text is matched by size, photos by width. */
  font: number;
  /** The tile itself, for a copy of it once it's gone. */
  element?: HTMLElement;
};
export type Spots = Map<string, Spot>;
export type Point = { x: number; y: number };
/** A photo that was on the last page. */
type Print = { key: string; spot: Spot; home: string | null; image: Node };

/** The physics table plugs in here (see physics.ts). */
export const hooks = {
  shock: (_at: Point, _power?: number) => {},
  nudge: (_element: HTMLElement, _delay?: number, _power?: number) => {},
};

/** `light`: this machine is struggling, so fewer things move (see physics.ts). */
export const pace = { light: false };

/** The window's size, remembered: asking the browser in the middle of moving
    things makes it work out the whole page again, for every photo. */
export const view = { w: 0, h: 0 };
const measure = () => {
  view.w = window.innerWidth;
  view.h = window.innerHeight;
};

const FLY = "cubic-bezier(0.22, 1.12, 0.36, 1)";
const SETTLE = "cubic-bezier(0.16, 1, 0.3, 1)";
/** A page that takes longer than this just appears. */
const PATIENCE = 4000;
const most = () => (pace.light ? 36 : 90);
/** Copies in the air at once. */
const loosest = () => (pace.light ? 12 : 34);

let here: string | null = null;
let previous: string | null = null;
let movedAt = Number.NEGATIVE_INFINITY;
let playedAt = Number.NEGATIVE_INFINITY;
let carried: Spots = new Map();
let homes: Spots = new Map();
let prints: Print[] = [];
/** Pins on the map we just left. */
let pinned: Spot[] = [];
let carriedAt = Number.NEGATIVE_INFINITY;
let press: (Point & { at: number }) | null = null;
let dealtAt: number | null = null;
/** What this page's lists have claimed so far; leftovers go after the last. */
let claims: {
  used: Set<string>;
  piles: Map<string, { unit: HTMLElement; spot: Spot }>;
} | null = null;

export { still };
/** For scrollTo and friends, which don't look at that setting themselves. */
export const scrolling = () => (still() ? "instant" : "smooth");

const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

/* The next two also run as text in the page (see early-wall.ts), so they can't
   use anything from outside themselves. */

/** Steady per-photo randomness, so a photo always tumbles its own way. */
export function quirk(key: string) {
  let hash = 7;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) | 0;
  }
  return ((hash >>> 0) % 1000) / 500 - 1;
}

/** How far along a sprung move is at `t` (0 to 1): overshoots, then settles. */
export function spring(t: number) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const zeta = 0.72;
  const omega = 5.6 / zeta;
  const damped = omega * Math.sqrt(1 - zeta * zeta);
  return (
    1 -
    Math.exp(-zeta * omega * t) *
      (Math.cos(damped * t) + ((zeta * omega) / damped) * Math.sin(damped * t))
  );
}

function spotOf(element: Element, text = false): Spot {
  const r = element.getBoundingClientRect();
  return {
    x: r.left + r.width / 2,
    y: r.top + r.height / 2,
    w: r.width,
    h: r.height,
    font: text ? Number.parseFloat(getComputedStyle(element).fontSize) : 0,
  };
}
/** On a pile, the print on top: it has its own shape, the pile doesn't. */
const coverOf = (element: Element) =>
  element.querySelector<HTMLElement>(".pile-card:last-child");
const inView = (spot: Spot) =>
  spot.w > 0 && spot.y + spot.h / 2 > 0 && spot.y - spot.h / 2 < view.h;

/** Remember where the press came from: that's what things come out of. */
export function trackPresses() {
  const onDown = (event: PointerEvent) => {
    const card = (event.target as Element).closest?.("[data-arrive]");
    const spot = card ? spotOf(card) : null;
    press = {
      x: spot?.x ?? event.clientX,
      y: spot?.y ?? event.clientY,
      at: performance.now(),
    };
  };
  measure();
  window.addEventListener("resize", measure, { passive: true });
  window.addEventListener("pointerdown", onDown, {
    capture: true,
    passive: true,
  });
  return () => {
    window.removeEventListener("resize", measure);
    window.removeEventListener("pointerdown", onDown, true);
  };
}

/** Where dialogs come from: the thing you just pressed. */
export const lastPress = () =>
  press && performance.now() - press.at < 1200 ? press : null;

// ------------------------------------------------------------ in the air --

type Toss = {
  delay?: number;
  /** Degrees it's turned when it leaves. */
  spin?: number;
  /** Pixels it swings out sideways on the way. */
  bend?: number;
  duration?: number;
  /** Where it ends up when that isn't "at rest, in place". */
  land?: { size?: number; turn?: number };
};
const FRAMES = 18;
const flying = new WeakMap<Element, Animation>();

/** Throw an element from one spot to where it is: an arc, a turn, a bounce. */
function toss(element: HTMLElement, from: Spot, to: Spot, how: Toss = {}) {
  const dx = from.x - to.x;
  const dy = from.y - to.y;
  const wide = from.w / to.w;
  const tall = from.h / to.h;
  // A banner is a very different shape on its card: match its short side.
  const stretched = Math.max(wide / tall, tall / wide) > 1.8;
  const size =
    from.font && to.font
      ? from.font / to.font
      : stretched
        ? Math.min(wide, tall)
        : Math.max(wide, tall);
  if (Math.abs(dx) + Math.abs(dy) < 1 && Math.abs(size - 1) < 0.01) return null;
  const far = Math.hypot(dx, dy) || 1;
  const wild = loose();
  const spin = (how.spin ?? 0) * wild;
  const bend = (how.bend ?? 0) * wild;
  const { delay = 0 } = how;
  const end = how.land?.size ?? 1;
  const turn = how.land?.turn ?? 0;
  const path: Keyframe[] = [];
  for (let i = 0; i <= FRAMES; i++) {
    const p = spring(i / FRAMES);
    const swing = Math.sin(Math.PI * clamp(p, 0, 1)) * bend;
    path.push({
      translate: `${(dx * (1 - p) - (dy / far) * swing).toFixed(1)}px ${(dy * (1 - p) + (dx / far) * swing).toFixed(1)}px`,
      scale: Math.max(0.02, size + (end - size) * p).toFixed(4),
      rotate: `${(spin * (1 - p) + turn * p).toFixed(2)}deg`,
    });
  }
  // On top while it flies. Not a keyframe: that would take the whole flight off
  // the graphics thread, and it has to stay smooth while the page is busy.
  element.dataset.flying = "";
  const flight = element.animate(path, {
    duration: how.duration ?? 520 + clamp(far * 0.16, 0, 190),
    delay,
    fill: "backwards",
  });
  flying.set(element, flight);
  const down = () => {
    if (flying.get(element) !== flight) return;
    flying.delete(element);
    delete element.dataset.flying;
  };
  flight.onfinish = down;
  flight.oncancel = down;
  return flight;
}

/** Names and numbers fly straight. */
function glide(element: HTMLElement, from: Spot, to: Spot) {
  toss(element, from, to, { duration: 520 });
}

let layer: HTMLElement | null = null;
/** A copy of a photo that isn't on this page any more. */
function copyOf(print: Print) {
  if (!layer?.isConnected) {
    layer = document.createElement("div");
    layer.setAttribute("aria-hidden", "true");
    layer.className = "loose-prints";
    document.body.appendChild(layer);
  }
  const { spot } = print;
  const copy = document.createElement("div");
  copy.className = "loose-print";
  copy.style.cssText = `left:${spot.x - spot.w / 2}px;top:${spot.y - spot.h / 2}px;width:${spot.w}px;height:${spot.h}px`;
  copy.appendChild(print.image);
  layer.appendChild(copy);
  return copy;
}
function imageOf(element: HTMLElement): Node | null {
  const images = element.querySelectorAll("img");
  const image = images[images.length - 1];
  if (!image) return null;
  const copy = document.createElement("img");
  copy.src = image.currentSrc || image.src;
  copy.decoding = "sync";
  copy.alt = "";
  return copy;
}
const gone = (copy: HTMLElement, flight: Animation | null) => {
  if (!flight) copy.remove();
  else {
    flight.onfinish = () => copy.remove();
    flight.oncancel = () => copy.remove();
  }
};

/** Off the table: a little hop, then gravity. */
function drop(copy: HTMLElement, print: Print, delay: number, sideways = 0) {
  const luck = quirk(print.key) * loose();
  const floor = view.h - print.spot.y + print.spot.h;
  const hop = -330 - Math.abs(luck) * 260;
  const gravity = 4600;
  const time =
    (-hop + Math.sqrt(hop * hop + 2 * gravity * Math.max(40, floor))) / gravity;
  const path: Keyframe[] = [];
  for (let i = 0; i <= FRAMES; i++) {
    const t = (time * i) / FRAMES;
    path.push({
      translate: `${((luck * 190 + sideways) * t).toFixed(1)}px ${(hop * t + (gravity * t * t) / 2).toFixed(1)}px`,
      rotate: `${(luck * 75 * t).toFixed(2)}deg`,
      scale: 1 - 0.12 * (i / FRAMES),
    });
  }
  gone(
    copy,
    copy.animate(path, {
      duration: time * 1000,
      delay,
      fill: "both",
    }),
  );
}

/** Pushed off the page, away from the thing that's opening. */
function blow(copy: HTMLElement, print: Print, from: Point) {
  const dx = print.spot.x - from.x;
  const dy = print.spot.y - from.y;
  const far = Math.hypot(dx, dy) || 1;
  const reach = Math.max(view.w, view.h) * 1.1;
  gone(
    copy,
    copy.animate(
      [
        { translate: "0 0", rotate: "0deg", scale: 1 },
        {
          translate: `${(dx / far) * reach}px ${(dy / far) * reach}px`,
          rotate: `${quirk(print.key) * 50}deg`,
          scale: 0.8,
        },
      ],
      { duration: 520, easing: "cubic-bezier(0.5, 0, 0.9, 0.6)", fill: "both" },
    ),
  );
}

/** Into a pile (or onto a pin). Returns when it lands, in ms. */
function land(copy: HTMLElement, print: Print, to: Spot, delay: number) {
  const { spot } = print;
  const luck = quirk(print.key) * loose();
  const far = Math.hypot(spot.x - to.x, spot.y - to.y);
  const duration = 380 + clamp(far * 0.2, 0, 200);
  const size = Math.min(to.w / spot.w, to.h / spot.h);
  const path: Keyframe[] = [];
  const steps = 14;
  const dx = to.x - spot.x;
  const dy = to.y - spot.y;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // Pick up slowly, arrive with some weight.
    const p = t * t * (3 - 2 * t);
    const swing = Math.sin(Math.PI * p) * (50 + Math.abs(luck) * 70);
    path.push({
      translate: `${(dx * p + (dy / (far || 1)) * swing * Math.sign(luck || 1)).toFixed(1)}px ${(dy * p - Math.abs(dx / (far || 1)) * swing).toFixed(1)}px`,
      scale: (1 + (size - 1) * p + Math.sin(Math.PI * p) * 0.06).toFixed(4),
      rotate: `${(luck * 12 * p + Math.sin(Math.PI * p) * luck * 22).toFixed(2)}deg`,
      opacity: i === steps ? 0 : 1,
    });
  }
  gone(copy, copy.animate(path, { duration, delay, fill: "both" }));
  return delay + duration;
}

// ------------------------------------------------------- between two pages --

/** Called while the old page is still in the document. */
export function leave(root: Element) {
  const now = performance.now();
  if (now - carriedAt > 60) {
    carried = new Map();
    homes = new Map();
    pinned = [];
    prints = [];
  }
  carriedAt = now;
  if (plain()) return;
  const album = here && journeyBetween("/", here) === "in" ? here : null;
  for (const element of root.querySelectorAll<HTMLElement>("[data-fly]")) {
    const key = element.dataset.fly as string;
    if (carried.has(key)) continue;
    const spot = spotOf(coverOf(element) ?? element, key.startsWith("name:"));
    if (!inView(spot)) continue;
    carried.set(key, spot);
    if (!key.startsWith("photo:")) continue;
    const unit = element.closest<HTMLElement>("[data-arrive]");
    const pile = unit?.dataset.arrive;
    if (pile?.startsWith("/") && !homes.has(pile)) homes.set(pile, spot);
    const image = prints.length < loosest() ? imageOf(element) : null;
    if (image) {
      prints.push({
        key,
        spot,
        image,
        home: unit?.dataset.home ?? (pile?.startsWith("/") ? null : album),
      });
    }
  }
}

const TABS = ["/", "/events", "/map"];
type Journey = "left" | "right" | "in" | "out" | "beside";

export function journeyBetween(from: string, to: string): Journey {
  const place = (path: string) => {
    const [, first = "", second] = path.split("/");
    const area = first === "series" ? "events" : first;
    return { tab: TABS.indexOf(`/${area}`), deep: Boolean(second) };
  };
  const a = place(from);
  const b = place(to);
  if (b.deep && !a.deep) return "in";
  if (a.deep && !b.deep && a.tab === b.tab) return "out";
  if (a.tab >= 0 && b.tab >= 0 && a.tab !== b.tab) {
    return b.tab > a.tab ? "right" : "left";
  }
  return a.deep && b.deep ? "in" : "beside";
}

/** Bring a freshly rendered set of photos or cards in from the last page. */
export function arrive(root: HTMLElement) {
  // After every layout effect of this commit (scroll included), before paint.
  queueMicrotask(() => {
    if (!view.h) measure();
    const now = performance.now();
    if (here === null || !root.isConnected || plain()) return;
    if (previous === null) {
      // The very first photos get dealt onto the table.
      if (dealtAt === null || now - dealtAt < 80) {
        if (root.querySelector("[data-arrive]")) dealtAt ??= now;
        deal(root);
      }
      return;
    }
    if (now - movedAt > PATIENCE) return;
    dealtAt ??= 0;
    playedAt = now;
    const how = journeyBetween(previous, here);
    const origin = press && now - press.at < PATIENCE ? press : null;

    const units: { unit: HTMLElement; spot: Spot }[] = [];
    for (const unit of root.querySelectorAll<HTMLElement>("[data-arrive]")) {
      const spot = spotOf(unit);
      if (inView(spot)) units.push({ unit, spot });
      if (units.length >= most()) break;
    }
    const names = [
      ...root.querySelectorAll<HTMLElement>('[data-fly^="name:"]'),
    ].map((element) => ({ element, spot: spotOf(element, true) }));
    const landed = new Set<HTMLElement>();
    if (!claims) {
      claims = { used: new Set(), piles: new Map() };
      // Runs once every list on the page has had its turn.
      queueMicrotask(() => tidy(how, origin));
    }
    const { used, piles } = claims;

    const flights = units.map(({ unit, spot }) => {
      const photo = unit.matches("[data-fly]")
        ? unit
        : unit.querySelector<HTMLElement>('[data-fly^="photo:"]');
      const from = photo ? carried.get(photo.dataset.fly as string) : undefined;
      let target = photo && photo !== unit ? spotOf(photo) : spot;
      const cover = photo && coverOf(photo);
      if (cover) {
        // The whole pile moves, but it's the cover that has to match.
        const { w, h } = spotOf(cover);
        target = { ...target, w, h };
      }
      const key = unit.dataset.arrive as string;
      if (key.startsWith("/") && photo) piles.set(key, { unit, spot: target });
      return { unit, spot, photo, from, target, key };
    });

    let out = 0;
    for (const { unit, spot, photo, from, target, key } of flights) {
      const home = unit.dataset.home ?? (how === "in" ? here : null);
      const pile =
        (home ? homes.get(home) : undefined) ??
        (previous === "/map" ? pinned[out % pinned.length] : undefined);
      if (photo && from) {
        used.add(photo.dataset.fly as string);
        landed.add(unit);
        toss(photo, from, target, { bend: quirk(key) * 40 });
      } else if (pile) {
        // Out of the album it lives in.
        toss(unit, pile, spot, {
          spin: quirk(key) * 40,
          bend: quirk(`${key}b`) * 120,
          delay: Math.min(out++ * 9, 170),
        });
      } else {
        enter(unit, spot, how, origin);
      }
    }
    for (const { element, spot } of names) {
      const from = carried.get(element.dataset.fly as string);
      const unit = element.closest<HTMLElement>("[data-arrive]");
      if (from && inView(spot) && (!unit || landed.has(unit))) {
        glide(element, from, spot);
      }
    }
  });
}

/** What the last page leaves behind: into its pile, or off the table. */
function tidy(how: Journey, origin: Point | null) {
  const { used, piles } = claims ?? { used: new Set(), piles: new Map() };
  claims = null;
  const loose = [...takeBack(), ...prints].filter(
    (print) => !used.has(print.key),
  );
  prints = [];
  const sideways = how === "left" ? 260 : how === "right" ? -260 : 0;
  let i = 0;
  for (const print of loose) {
    const copy = copyOf(print);
    const pile = print.home ? piles.get(print.home) : undefined;
    if (pile) {
      const at = land(copy, print, pile.spot, Math.min(i++ * 11, 190));
      hooks.nudge(pile.unit, at - 30, 0.8);
    } else if (how === "in" && origin) blow(copy, print, origin);
    else {
      const wave = (print.spot.x / view.w) * 90;
      drop(copy, print, wave, sideways);
    }
  }
}

/** Photos the page dealt before the app was there, and how far along they are. */
let handed: { at: number; times: Map<string, number> } | null = null;
export function takeOver(times: Map<string, number>) {
  handed = times.size > 0 ? { at: performance.now(), times } : null;
}

/** Dealt one by one from below the screen, top row first. */
function deal(root: HTMLElement) {
  const wide = view.w;
  const tall = view.h;
  const hand: { unit: HTMLElement; spot: Spot }[] = [];
  for (const unit of root.querySelectorAll<HTMLElement>("[data-arrive]")) {
    const spot = spotOf(unit);
    if (inView(spot)) hand.push({ unit, spot });
    if (hand.length >= most()) break;
  }
  const before = handed;
  handed = null;
  hand.forEach(({ unit, spot }, i) => {
    const key = unit.dataset.arrive as string;
    const time = before?.times.get(key);
    if (before && (time === undefined || time > 1100)) return;
    const flight = toss(
      unit,
      {
        ...spot,
        x: wide / 2 + (spot.x - wide / 2) * 0.35,
        y: tall + spot.h,
      },
      spot,
      {
        spin: quirk(key) * 55,
        bend: quirk(`${key}b`) * 90,
        delay: Math.min(i * 16, 320),
        duration: 720,
      },
    );
    if (before && flight && time !== undefined) {
      flight.currentTime = time + performance.now() - before.at;
    }
  });
}

function enter(
  unit: HTMLElement,
  spot: Spot,
  how: Journey,
  origin: Point | null,
) {
  const row = clamp(spot.y / view.h, 0, 1);
  const key = unit.dataset.arrive as string;
  const luck = quirk(key);
  if (origin && how === "in") {
    // Out of the thing you pressed.
    toss(unit, { ...spot, ...origin, w: spot.w * 0.3, h: spot.h * 0.3 }, spot, {
      spin: luck * 40,
      bend: quirk(`${key}b`) * 110,
      delay: clamp(
        Math.hypot(origin.x - spot.x, origin.y - spot.y) / 9,
        0,
        130,
      ),
    });
    return;
  }
  if (how === "out") {
    // Make room, then close in around the album that came back.
    const middle = origin ?? {
      x: view.w / 2,
      y: view.h / 2,
    };
    toss(
      unit,
      {
        ...spot,
        x: spot.x + (spot.x - middle.x) * 0.55,
        y: spot.y + (spot.y - middle.y) * 0.55,
      },
      spot,
      { spin: luck * 14 },
    );
    return;
  }
  // The wall swings in: the lower the row, the further it has to come.
  const side = how === "right" ? 1 : how === "left" ? -1 : 0;
  toss(
    unit,
    {
      ...spot,
      x: spot.x + side * (90 + row * 260),
      y: spot.y + (side ? 30 : 60 + row * 200),
    },
    spot,
    { spin: luck * 9 + side * 5, delay: row * 60 },
  );
}

/** The shell calls this on every new path; pages without photos slide in. */
export function moved(path: string, main: HTMLElement | null) {
  if (here === path) return;
  previous = here;
  here = path;
  movedAt = performance.now();
  const from = previous;
  if (from === null) return;
  queueMicrotask(() => {
    if (!main || still() || performance.now() - playedAt < 60) return;
    const how = journeyBetween(from, path);
    if (plain()) {
      // Just enough to see that it's another page.
      const x = how === "right" ? 14 : how === "left" ? -14 : 0;
      main.animate(
        [
          { translate: `${x}px 0`, opacity: 0 },
          { translate: "0 0", opacity: 1 },
        ],
        { duration: 200, easing: "ease-out" },
      );
      return;
    }
    if (path === "/map" && wobbly()) swarm();
    else loosen();
    const x = how === "right" ? 60 : how === "left" ? -60 : 0;
    main.animate(
      [
        { translate: `${x}px ${x ? 0 : how === "out" ? -22 : 22}px` },
        { translate: "0 0" },
      ],
      { duration: 460, easing: FLY },
    );
  });
}

// ------------------------------------------------------------ in between --

/** Picked up off the last page, waiting for the next one to be there. */
let waiting: { print: Print; copy: HTMLElement; w: number; h: number }[] = [];
let giveUp: ReturnType<typeof setTimeout> | undefined;

function lift(place: (print: Print, i: number) => Spot, patience: number) {
  waiting = [
    ...waiting,
    ...prints.map((print, i) => {
      const copy = copyOf(print);
      const spot = place(print, i);
      copy.animate(
        [
          { translate: "0 0", scale: 1, rotate: "0deg" },
          {
            translate: `${spot.x - print.spot.x}px ${spot.y - print.spot.y}px`,
            scale: spot.w / print.spot.w,
            rotate: `${quirk(print.key) * 9}deg`,
          },
        ],
        {
          duration: 480,
          delay: Math.min(i * 5, 90),
          easing: FLY,
          fill: "both",
        },
      );
      return { print, copy, w: spot.w, h: spot.h };
    }),
  ];
  prints = [];
  clearTimeout(giveUp);
  giveUp = setTimeout(() => settle(() => null), patience);
}

/** Swap the waiting copies for prints that start where those hang now. */
function takeBack(): Print[] {
  clearTimeout(giveUp);
  const spots = waiting.map(({ copy }) => spotOf(copy));
  const back = waiting.map(({ print, copy, w, h }, i) => {
    const { x, y } = spots[i];
    const image = copy.firstChild ?? print.image;
    copy.remove();
    return { ...print, image, spot: { x, y, w, h, font: 0 } };
  });
  waiting = [];
  return back;
}

/** The page is still loading: photos come loose and wait. */
const loosen = () =>
  lift(
    ({ spot, key }) => ({
      ...spot,
      x: spot.x + (spot.x - view.w / 2) * -0.06,
      y: spot.y + quirk(`${key}y`) * 16,
      w: spot.w * 0.86,
      h: spot.h * 0.86,
    }),
    700,
  );

/** Off to the map: photos shrink into a loose swarm until it's ready. */
const swarm = () =>
  lift(({ spot }, i) => {
    const wide = view.w;
    const tall = view.h;
    const angle = i * 2.4;
    const reach = 0.075 * Math.sqrt(i + 3);
    const size = 58 / Math.max(spot.w, spot.h);
    return {
      x: wide / 2 + Math.cos(angle) * reach * Math.min(wide, tall * 1.7),
      y: tall / 2 + Math.sin(angle) * reach * tall,
      w: spot.w * size,
      h: spot.h * size,
      font: 0,
    };
  }, 3500);

/**
 * The map is ready. `locate` says where a photo belongs on screen; photos
 * without a place fall off.
 */
export function settle(locate: (id: string) => Point | null) {
  takeBack().forEach((print, i) => {
    const to = locate(print.key.slice("photo:".length));
    const copy = copyOf(print);
    if (to) {
      const pin = { ...to, w: 44, h: 44, font: 0 };
      land(copy, print, pin, Math.min(i * 12, 200));
    } else drop(copy, print, i * 8);
  });
}

/** Leaving the map: photos come out of the pins. */
export function leaveFrom(pins: { photo: string | null; element: Element }[]) {
  if (performance.now() - carriedAt > 60) {
    carried = new Map();
    homes = new Map();
    pinned = [];
    prints = [];
  }
  carriedAt = performance.now();
  for (const { photo, element } of pins) {
    const spot = spotOf(element);
    if (!inView(spot)) continue;
    pinned.push(spot);
    if (photo) carried.set(`photo:${photo}`, spot);
  }
}

// ------------------------------------------------------------ same page --

/** Where everything is right now, mid-flight included. */
export function spotsIn(root: Element): Spots {
  const spots: Spots = new Map();
  for (const element of root.querySelectorAll<HTMLElement>("[data-arrive]")) {
    const spot = spotOf(element);
    if (inView(spot)) {
      spots.set(element.dataset.arrive as string, { ...spot, element });
    }
  }
  return spots;
}

/**
 * Everything tumbles from where it was to where it belongs now, what's new pops
 * in, and what was taken away falls off. With an `origin` (resizing) things
 * only move: the ones that left the screen are still there, further down.
 */
export function reflow(root: Element, before: Spots, origin?: Point | null) {
  if (plain()) return;
  const elements = [...root.querySelectorAll<HTMLElement>("[data-arrive]")];
  for (const element of elements) {
    for (const animation of element.getAnimations()) animation.cancel();
  }
  // Read everything, then write.
  const after = elements
    .map((element) => ({ element, to: spotOf(element) }))
    .filter(({ element, to }) => {
      const from = before.get(element.dataset.arrive as string);
      return inView(to) || from;
    })
    .slice(0, most() * 2);
  const kept = new Set(
    elements.map((element) => element.dataset.arrive as string),
  );
  for (const { element, to } of after) {
    const key = element.dataset.arrive as string;
    const from = before.get(key);
    const delay = origin
      ? clamp(Math.hypot(to.x - origin.x, to.y - origin.y) * 0.08, 0, 110)
      : 0;
    if (from) {
      const far = Math.hypot(from.x - to.x, from.y - to.y);
      toss(element, from, to, {
        delay,
        bend: quirk(key) * clamp(far * 0.25, 0, 90),
        spin: quirk(`${key}s`) * clamp(far * 0.02, 0, 9),
      });
    } else {
      element.animate(
        [
          { scale: 0.3, rotate: `${quirk(key) * 24}deg`, opacity: 0 },
          { opacity: 1, offset: 0.3 },
          { scale: 1, rotate: "0deg", opacity: 1 },
        ],
        {
          duration: 460,
          delay: delay + 60 + Math.abs(quirk(key)) * 80,
          easing: "cubic-bezier(0.3, 1.5, 0.5, 1)",
          fill: "backwards",
        },
      );
    }
  }
  if (origin) return;
  let i = 0;
  for (const [key, spot] of before) {
    if (kept.has(key) || !spot.element || i >= loosest()) continue;
    const face =
      spot.element.querySelector<HTMLElement>('[data-fly^="photo:"]') ??
      spot.element;
    const image = imageOf(face);
    if (!image) continue;
    // A card's text stays behind; only its cover falls.
    const card = face !== spot.element;
    const cover = coverOf(face)?.style;
    const part = (value?: string) =>
      (Number.parseFloat(value ?? "") || 0) / 100;
    const tall = spot.w * 0.75;
    const print: Print = {
      key,
      home: null,
      image,
      spot: card
        ? {
            ...spot,
            y:
              spot.y -
              spot.h / 2 +
              tall * (cover ? part(cover.top) + part(cover.height) / 2 : 0.5),
            w: cover ? spot.w * part(cover.width) : spot.w,
            h: cover ? tall * part(cover.height) : tall,
          }
        : spot,
    };
    drop(copyOf(print), print, i++ * 7);
  }
}
