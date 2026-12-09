import assert from "node:assert/strict";
import test from "node:test";
import { createLightboxTransition } from "./lightbox-transition.ts";

const wait = () => new Promise((resolve) => setTimeout(resolve, 30));

test("new motion interrupts settling instead of being rejected", async () => {
  const state = createLightboxTransition();
  const changes = [];
  const first = state.begin("settling");
  state.schedule(first, 1, () => changes.push("stale"));
  const latest = state.begin("settling");
  state.schedule(latest, 1, () => changes.push("latest"));
  await wait();
  assert.deepEqual(changes, ["latest"]);
  assert.equal(state.finish(first), false);
  assert.equal(state.finish(latest), true);
  state.dispose();
});

test("Escape cancels settling and invalidates its completion", async () => {
  const state = createLightboxTransition();
  const changes = [];
  const slide = state.begin("settling");
  state.schedule(slide, 1, () => changes.push("next"));
  const close = state.begin("closing");
  state.schedule(close, 1, () => changes.push("close"));
  assert.equal(state.finish(slide), false);
  await wait();
  assert.deepEqual(changes, ["close"]);
});

test("repeated Escape closes exactly once and cannot start navigation", async () => {
  const state = createLightboxTransition();
  let closed = 0;
  const close = state.begin("closing");
  state.schedule(close, 1, () => closed++);
  for (let i = 0; i < 50; i++) {
    assert.equal(state.begin("closing"), null);
    assert.equal(state.begin("settling"), null);
  }
  await wait();
  assert.equal(closed, 1);
});

test("unmount mid-transition cancels every pending callback", async () => {
  for (const phase of ["settling", "closing"]) {
    const state = createLightboxTransition();
    let called = false;
    const token = state.begin(phase);
    state.schedule(token, 1, () => {
      called = true;
    });
    state.dispose();
    await wait();
    assert.equal(called, false, phase);
    assert.equal(state.finish(token), false);
    assert.equal(state.begin("closing"), null);
  }
});

test("StrictMode/hide-reveal cleanup invalidates callbacks without replaying entry", async () => {
  const state = createLightboxTransition();
  let stale = false;
  const token = state.begin("settling");
  state.schedule(token, 1, () => {
    stale = true;
  });
  state.dispose();
  state.activate();
  assert.equal(state.phase, "open");
  assert.equal(state.finish(token), false);
  await wait();
  assert.equal(stale, false);
});

test("navigation can cancel settling immediately, then Escape preempts motion", () => {
  const state = createLightboxTransition();
  const settle = state.begin("settling");
  state.reset();
  assert.equal(state.phase, "open");
  assert.notEqual(state.begin("closing"), null);
  assert.equal(state.finish(settle), false);
  state.dispose();
});

test("a parent-driven photo change invalidates the previous slide", async () => {
  const state = createLightboxTransition();
  let stale = false;
  const token = state.begin("settling");
  state.schedule(token, 1, () => {
    stale = true;
  });
  state.reset();
  await wait();
  assert.equal(stale, false);
  assert.equal(state.finish(token), false);
  assert.equal(state.phase, "open");
});
