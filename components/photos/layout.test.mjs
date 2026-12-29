import assert from "node:assert/strict";
import test from "node:test";
import { clusterByAlbum, layoutBlocks } from "./layout.ts";

const photo = (id, takenAt, album = "a", extra = {}) => ({
  id,
  width: 1200,
  height: 800,
  mimeType: "image/jpeg",
  takenAt,
  uploadedAt: new Date("2026-01-03"),
  event: { id: album, name: `Album ${album}`, slug: album },
  ...extra,
});
const items = [
  photo("1", "2025-01-02"),
  photo("2", "2025-01-01", "b", { width: 800, height: 1200 }),
];
const headers = (blocks) => blocks.filter((b) => b.type === "header");

test("each day gets one line, naming the album only where it isn't obvious", () => {
  const options = { gap: 4, grouped: true };
  const inside = layoutBlocks(items, 1000, options);
  assert.equal(headers(inside.blocks).length, 2);
  assert.equal(headers(inside.blocks)[0].album, undefined);
  const all = layoutBlocks(items, 1000, { ...options, showAlbum: true });
  assert.equal(headers(all.blocks)[1].album.name, "Album b");
});

test("uploaded-date sorting groups by upload date rather than capture date", () => {
  const { blocks } = layoutBlocks(items, 1000, {
    gap: 4,
    grouped: true,
    dateSource: "uploaded",
  });
  assert.equal(headers(blocks).length, 1);
  assert.match(headers(blocks)[0].key, /^2026-01-03/);
});

test("full rows span the width and photos keep their proportions", () => {
  const list = Array.from({ length: 40 }, (_, i) =>
    photo(`${i}`, "2025-01-02"),
  );
  const { blocks } = layoutBlocks(list, 1200, { gap: 4, grouped: true });
  const rows = blocks.filter((b) => b.type === "row");
  for (const [i, row] of rows.entries()) {
    const last = row.tiles.at(-1);
    if (i < rows.length - 1) {
      assert.ok(Math.abs(last.x + last.w - 1200) < 0.01);
    }
    for (const tile of row.tiles) {
      assert.ok(Math.abs(tile.w / row.h - 1.5) < 0.001);
    }
  }
});

test("albums from the same day are kept together, days stay in order", () => {
  const mixed = [
    photo("1", "2025-01-02", "a"),
    photo("2", "2025-01-02", "b"),
    photo("3", "2025-01-02", "a"),
    photo("4", "2025-01-01", "b"),
  ];
  assert.deepEqual(
    clusterByAlbum(mixed).map((item) => item.id),
    ["1", "3", "2", "4"],
  );
});
