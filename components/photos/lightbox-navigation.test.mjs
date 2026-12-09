import assert from "node:assert/strict";
import test from "node:test";
import {
  createLightboxNavigation,
  stepLightboxPosition,
  visibleLightboxIndices,
} from "./lightbox-navigation.ts";

const items = Array.from({ length: 201 }, (_, i) => ({ id: String(i) }));

test("100 inputs advance 100 photos without waiting for a parent render", () => {
  const navigation = createLightboxNavigation("0");
  for (let i = 1; i <= 100; i++) {
    assert.equal(navigation.move(items, 1), String(i));
  }
});

test("reversing mid-flight uses the latest requested photo", () => {
  const navigation = createLightboxNavigation("0");
  for (let i = 0; i < 80; i++) navigation.move(items, 1);
  for (let i = 79; i >= 0; i--) {
    assert.equal(navigation.move(items, -1), String(i));
  }
  assert.equal(navigation.move(items, -1), null);
});

test("parent-driven changes synchronize the navigation cursor by identity", () => {
  const navigation = createLightboxNavigation("10");
  navigation.sync("40");
  assert.equal(navigation.move(items, 1), "41");
  assert.equal(navigation.move([{ id: "41" }, ...items.slice(42)], 1), "42");
});

test("motion can retarget and reverse from its actual position without jumping", () => {
  let position = stepLightboxPosition(0, 100, 16);
  assert.ok(position > 0 && position < 100);
  const before = position;
  position = stepLightboxPosition(position, 0, 16);
  assert.ok(position > 0 && position < before);
  for (let i = 0; i < 100; i++) {
    position = stepLightboxPosition(position, 0, 16);
  }
  assert.equal(position, 0);
});

test("visible slides cover the moving viewport even far from the destination", () => {
  for (const position of [0, 0.1, 25.7, 99.9, 200]) {
    const indices = visibleLightboxIndices(position, 180, items.length);
    assert.ok(indices.includes(Math.floor(position)));
    assert.ok(indices.includes(Math.ceil(position)));
    assert.ok(indices.includes(180));
    assert.ok(indices.length <= 7, "the rail must not mount the whole library");
    assert.ok(indices.every((i) => i >= 0 && i < items.length));
  }
});
