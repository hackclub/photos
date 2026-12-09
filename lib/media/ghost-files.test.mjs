import assert from "node:assert/strict";
import test from "node:test";
import { isGhostKey } from "./ghost-files.ts";

const liveId = "559f0de8-6657-4686-b850-3a462966ca78";
const goneId = "11111111-2222-4333-8444-555555555555";

test("derivatives belong to their live media row", () => {
  const live = new Set([liveId]);
  assert.equal(
    isGhostKey(`derived/${liveId}/none/s.jpg`, new Set(), live),
    false,
  );
  assert.equal(
    isGhostKey(`derived/${goneId}/none/s.jpg`, new Set(), live),
    true,
  );
});

test("referenced originals, banners and exports are kept", () => {
  const found = new Set([
    `media/${liveId}/original.jpg`,
    "exports/x/archive.zip",
  ]);
  assert.equal(
    isGhostKey(`media/${liveId}/original.jpg`, found, new Set()),
    false,
  );
  assert.equal(isGhostKey("exports/x/archive.zip", found, new Set()), false);
  assert.equal(isGhostKey("media/orphan.bin", found, new Set()), true);
});

test("a canonical poster is kept when its media row exists", () => {
  const live = new Set([liveId]);
  const canonical = `media/${liveId}/thumbnail.jpg`;
  assert.equal(isGhostKey(canonical, new Set([canonical]), live), false);
});
