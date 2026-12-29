import assert from "node:assert/strict";
import { test } from "node:test";
import { captureGuided } from "./capture";

test("a tracker with no usable readings falls back without long pose waits", async () => {
  const originalTimeout = globalThis.setTimeout;
  const originalNow = Date.now;
  const originalDocument = globalThis.document;
  let elapsed = 0;
  const states: string[] = [];
  try {
    Date.now = () => elapsed;
    globalThis.setTimeout = ((callback: () => void, delay: number) => {
      elapsed += delay;
      callback();
      return 0;
    }) as unknown as typeof setTimeout;
    globalThis.document = {
      createElement: () => ({
        getContext: () => ({ drawImage() {} }),
        toBlob: (callback: (blob: Blob) => void) =>
          callback(new Blob(["frame"])),
      }),
    } as unknown as Document;
    const frames = await captureGuided(
      { videoWidth: 1280, videoHeight: 720 } as HTMLVideoElement,
      (state) => states.push(state.message),
      () => false,
      { available: true, latest: () => null, ink: 0, stop() {} },
    );
    assert.equal(frames.length, 7);
    assert.match(states[0], /face in the picture/);
    assert.ok(elapsed <= 11_000, `Capture stalled for ${elapsed}ms`);
  } finally {
    globalThis.setTimeout = originalTimeout;
    Date.now = originalNow;
    globalThis.document = originalDocument;
  }
});
