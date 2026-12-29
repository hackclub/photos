/**
 * How much the site moves, per device:
 *  - full    everything: photos wobble when you scroll, pins swing on the map
 *  - some    photos still fly between pages, but nothing moves because you
 *            scroll or drag the map. That's what makes people feel sick.
 *  - little  no springs: things slide or fade a bit and that's it
 *  - none    reduced motion
 *
 * The layout puts it on <html data-jiggle>, from a cookie. Someone whose device
 * asks for less motion always gets none.
 */
export const JIGGLES = ["none", "little", "some", "full"] as const;
export type Jiggle = (typeof JIGGLES)[number];
export const JIGGLE_COOKIE = "jiggle";
export const DEFAULT_JIGGLE: Jiggle = "some";

export const asJiggle = (value: unknown): Jiggle | null =>
  JIGGLES.find((one) => one === value) ?? null;

const REDUCE = "(prefers-reduced-motion: reduce)";
/** The device's own setting. It wins. */
export const deviceCalm = () => window.matchMedia(REDUCE).matches;

/** What was picked here, whatever the device says. */
export const pickedJiggle = (): Jiggle =>
  asJiggle(document.documentElement.dataset.jiggle) ?? DEFAULT_JIGGLE;
export const jiggle = (): Jiggle => (deviceCalm() ? "none" : pickedJiggle());

/** Nothing moves. */
export const still = () => jiggle() === "none";
/** Nothing flies, springs or leans either. */
export const plain = () => {
  const now = jiggle();
  return now === "none" || now === "little";
};
/** Things may move because you scroll or drag. */
export const wobbly = () => jiggle() === "full";
/** How wild the throws and knocks are. */
export const loose = () => (wobbly() ? 1 : 0.45);

const listeners = new Set<() => void>();
export function onJiggle(tell: () => void) {
  const query = window.matchMedia(REDUCE);
  query.addEventListener("change", tell);
  listeners.add(tell);
  return () => {
    query.removeEventListener("change", tell);
    listeners.delete(tell);
  };
}

export function setJiggle(next: Jiggle) {
  document.documentElement.dataset.jiggle = next;
  for (const tell of listeners) tell();
  // From the server, because Safari forgets a script's cookies after a week.
  void fetch("/api/jiggle", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jiggle: next }),
    keepalive: true,
  }).catch(() => {});
}

/** CSS can't ask "this device or this choice", so <html> gets a mark. */
export const CALM_SCRIPT = `(function(){var q=matchMedia("${REDUCE}"),f=function(){document.documentElement.toggleAttribute("data-calm",q.matches)};f();q.addEventListener("change",f)})()`;
