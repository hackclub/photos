import assert from "node:assert/strict";
import { test } from "node:test";
import { loadFaceTracker, readLandmarks, shouldUseFaceGuide } from "./tracker";

test("lightweight mode is based on device capabilities, not screen size", () => {
  assert.equal(shouldUseFaceGuide({ cores: 2 }), false);
  assert.equal(shouldUseFaceGuide({ memory: 2 }), false);
  assert.equal(shouldUseFaceGuide({ saveData: true }), false);
  assert.equal(shouldUseFaceGuide({ connection: "2g" }), false);
  assert.equal(shouldUseFaceGuide({ cores: 8, memory: 8 }), true);
  assert.equal(shouldUseFaceGuide({}), true);
});

test("resized inference keeps normalized coordinates and reports missing faces", () => {
  assert.deepEqual(readLandmarks([]), {
    faces: 0,
    cx: 0,
    cy: 0,
    size: 0,
    cutOff: false,
    yaw: null,
    points: [],
  });
  const points = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
  points[234] = { x: 0.3, y: 0.4 };
  points[454] = { x: 0.7, y: 0.6 };
  points[1] = { x: 0.5, y: 0.5 };
  const reading = readLandmarks([points]);
  assert.equal(reading.cx, 0.5);
  assert.equal(reading.cy, 0.5);
  assert.ok(Math.abs((reading.yaw ?? 0) - 0.5) < 0.001);
  assert.equal(reading.points, points);
});

test("a model that never loads is terminated at the deadline, not awaited forever", async () => {
  const originalWorker = globalThis.Worker;
  const originalBitmap = globalThis.createImageBitmap;
  const originalNavigator = Object.getOwnPropertyDescriptor(
    globalThis,
    "navigator",
  );
  const originalTimeout = globalThis.setTimeout;
  let deadline = 0;
  let expire: (() => void) | undefined;
  let terminated = false;
  try {
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { hardwareConcurrency: 8 },
    });
    globalThis.Worker = class {
      postMessage() {}
      terminate() {
        terminated = true;
      }
    } as unknown as typeof Worker;
    globalThis.createImageBitmap =
      (() => {}) as unknown as typeof createImageBitmap;
    globalThis.setTimeout = ((callback: () => void, delay: number) => {
      deadline = delay;
      expire = callback;
      return 0;
    }) as unknown as typeof setTimeout;
    const loading = loadFaceTracker();
    assert.equal(deadline, 3500);
    expire?.();
    assert.equal(await loading, null);
    assert.equal(terminated, true);
    // Don't repeatedly download a broken/heavy model during this page visit.
    assert.equal(await loadFaceTracker(), null);
  } finally {
    globalThis.Worker = originalWorker;
    globalThis.createImageBitmap = originalBitmap;
    globalThis.setTimeout = originalTimeout;
    if (originalNavigator)
      Object.defineProperty(globalThis, "navigator", originalNavigator);
    else Reflect.deleteProperty(globalThis, "navigator");
  }
});
