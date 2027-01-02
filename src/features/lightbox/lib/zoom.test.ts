import assert from "node:assert/strict";
import test from "node:test";
import { createLightboxZoom, MAX_ZOOM } from "./zoom";

type Zoom = ReturnType<typeof createLightboxZoom>;

globalThis.requestAnimationFrame = (callback) =>
  Number(setTimeout(() => callback(performance.now()), 4));
globalThis.cancelAnimationFrame = clearTimeout;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
// A 3:2 photo filling a 1200 × 800 stage.
const FRAME = { w: 1200, h: 800, boxW: 1200, boxH: 800, cx: 600, cy: 400 };

function setup(frame = FRAME, still = true) {
  const zoom = createLightboxZoom();
  const node = { style: {} } as HTMLElement;
  zoom.attach(node);
  zoom.fit(frame, still);
  return { zoom, node };
}
/** Which spot of the photo is at a point on the screen. */
const under = ({ s, x, y }: Zoom["now"], px: number, py: number) => [
  (px - FRAME.cx - x) / s,
  (py - FRAME.cy - y) / s,
];
const near = (actual: number, expected: number, slack = 0.01) =>
  assert.ok(
    Math.abs(actual - expected) <= slack,
    `${actual} should be about ${expected}`,
  );

let clock = 0;
const wheel = (
  zoom: Zoom,
  {
    after = 8,
    ...event
  }: Partial<WheelEvent> & {
    after?: number;
    wheelDeltaY?: number;
  },
) => {
  clock += after;
  zoom.wheel({
    deltaX: 0,
    deltaY: 0,
    deltaMode: 0,
    ctrlKey: false,
    clientX: 600,
    clientY: 400,
    timeStamp: clock,
    ...event,
  } as WheelEvent);
};

test("a trackpad pinch keeps the spot under the cursor where it is", () => {
  const { zoom } = setup();
  const before = under(zoom.now, 800, 300);
  for (let i = 0; i < 40; i++) {
    wheel(zoom, {
      deltaY: -3,
      // What Chrome really sends for a pinch.
      wheelDeltaY: 120,
      ctrlKey: true,
      clientX: 800,
      clientY: 300,
      after: i ? 8 : 1000,
    });
  }
  near(zoom.now.s, Math.exp(1.2));
  const after = under(zoom.now, 800, 300);
  near(after[0], before[0]);
  near(after[1], before[1]);
  zoom.reset();
});

test("every event of a burst counts, without a render in between", () => {
  const { zoom } = setup();
  for (let i = 0; i < 10; i++) {
    wheel(zoom, { deltaY: -10, ctrlKey: true, after: i ? 0 : 1000 });
  }
  near(zoom.now.s, Math.E);
  zoom.reset();
});

test("pinching out too far gives a little, then goes back", async () => {
  const { zoom } = setup();
  for (let i = 0; i < 30; i++) {
    wheel(zoom, { deltaY: 4, ctrlKey: true, after: i ? 8 : 1000 });
  }
  assert.ok(zoom.now.s < 1 && zoom.now.s > 0.6);
  assert.equal(zoom.zoomed, false);
  await wait(180);
  assert.deepEqual(zoom.now, { s: 1, x: 0, y: 0 });
});

test("two fingers on a trackpad move a zoomed photo and stop at its edge", () => {
  const { zoom } = setup();
  zoom.toggle(600, 400);
  const { s } = zoom.now;
  wheel(zoom, { deltaX: 30, deltaY: 12, wheelDeltaY: -36, after: 1000 });
  assert.deepEqual(zoom.now, { s, x: -30, y: -12 });
  for (let i = 0; i < 100; i++) wheel(zoom, { deltaX: 90, deltaY: 1 });
  near(zoom.now.x, -(1200 * s - 1200) / 2);
  assert.equal(zoom.now.s, s);
});

test("a pinch can go straight over into moving the photo", () => {
  const { zoom } = setup();
  for (let i = 0; i < 20; i++) {
    wheel(zoom, { deltaY: -5, ctrlKey: true, after: i ? 8 : 1000 });
  }
  const { s } = zoom.now;
  wheel(zoom, { deltaX: 20, deltaY: 3, wheelDeltaY: -9 });
  assert.deepEqual(zoom.now, { s, x: -20, y: -3 });
});

test("scrolling a trackpad does nothing to a photo that isn't zoomed", () => {
  const { zoom } = setup();
  wheel(zoom, { deltaY: 7, wheelDeltaY: -21, after: 1000 });
  wheel(zoom, { deltaX: 80, deltaY: 40, wheelDeltaY: -120 });
  assert.deepEqual(zoom.now, { s: 1, x: 0, y: 0 });
});

test("a mouse wheel zooms in clicks and never past the ends", () => {
  const { zoom } = setup();
  wheel(zoom, { deltaY: -4.0002, wheelDeltaY: 120, after: 1000 });
  near(zoom.now.s, 1.25);
  for (let i = 0; i < 30; i++) wheel(zoom, { deltaY: -100, wheelDeltaY: 120 });
  assert.equal(zoom.now.s, MAX_ZOOM);
  for (let i = 0; i < 30; i++) wheel(zoom, { deltaY: 100, wheelDeltaY: -120 });
  assert.deepEqual(zoom.now, { s: 1, x: 0, y: 0 });
});

test("the photo stays between two fingers", () => {
  const { zoom } = setup();
  zoom.grab([
    { x: 500, y: 400 },
    { x: 700, y: 400 },
  ]);
  const before = under(zoom.now, 600, 400);
  zoom.drag(
    [
      { x: 350, y: 430 },
      { x: 950, y: 430 },
    ],
    10,
  );
  near(zoom.now.s, 3);
  const after = under(zoom.now, 650, 430);
  near(after[0], before[0]);
  near(after[1], before[1]);
});

test("lifting one finger of a pinch doesn't make it jump or fly off", () => {
  const { zoom } = setup();
  zoom.grab([
    { x: 500, y: 400 },
    { x: 700, y: 400 },
  ]);
  zoom.drag(
    [
      { x: 300, y: 400 },
      { x: 900, y: 400 },
    ],
    10,
  );
  const before = zoom.now;
  zoom.grab([{ x: 900, y: 400 }]);
  assert.deepEqual(zoom.now, before);
  zoom.drag([{ x: 904, y: 400 }], 20);
  near(zoom.now.x, before.x + 4);
  zoom.drag([{ x: 908, y: 400 }], 28);
  zoom.drop(30);
  near(zoom.now.x, before.x + 8);
});

test("grabbing a photo that's past its edge doesn't make it jump", () => {
  const { zoom } = setup();
  zoom.toggle(600, 400);
  zoom.grab([{ x: 0, y: 0 }]);
  zoom.drag([{ x: 1500, y: 0 }], 10);
  const before = zoom.now;
  assert.ok(before.x > (1200 * before.s - 1200) / 2);
  zoom.grab([{ x: 200, y: 200 }]);
  zoom.drag([{ x: 200, y: 200 }], 20);
  near(zoom.now.x, before.x);
  zoom.drop(200);
  near(zoom.now.x, (1200 * before.s - 1200) / 2);
});

test("a flick carries on, and lands inside", async () => {
  const { zoom } = setup(FRAME, false);
  zoom.toggle(600, 400);
  await wait(500);
  zoom.grab([{ x: 600, y: 400 }]);
  for (let i = 1; i <= 6; i++) zoom.drag([{ x: 600 + i * 12, y: 400 }], i * 10);
  const released = zoom.now.x;
  zoom.drop(62);
  await wait(60);
  assert.ok(zoom.now.x > released + 10);
  await wait(1900);
  near(zoom.now.x, released + 1.2 * 300, 1);
});

test("a double tap goes in and back out, and says so once each", () => {
  const { zoom } = setup();
  const said: boolean[] = [];
  zoom.listen((zoomed) => said.push(zoomed));
  zoom.toggle(300, 200);
  assert.ok(zoom.now.s >= 2.5);
  zoom.toggle(300, 200);
  assert.deepEqual(zoom.now, { s: 1, x: 0, y: 0 });
  assert.deepEqual(said, [true, false]);
});

test("the next photo starts out normal, and the last one is put back", () => {
  const { zoom, node } = setup();
  zoom.toggle(300, 200);
  assert.match(node.style.transform, /scale/);
  const next = { style: {} } as HTMLElement;
  zoom.attach(null);
  zoom.attach(next);
  assert.equal(node.style.transform, "");
  assert.equal(node.style.willChange, "");
  assert.equal(zoom.zoomed, false);
});
