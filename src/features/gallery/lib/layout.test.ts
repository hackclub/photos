import assert from "node:assert/strict";
import test from "node:test";
import type { MediaItem } from "@/lib/media-types";
import { clusterByAlbum, layoutBlocks } from "./layout";

type Blocks = ReturnType<typeof layoutBlocks>["blocks"];

/** Only what the layout looks at. */
const photo = (
  id: string,
  takenAt: string | null,
  album = "a",
  extra: Partial<MediaItem> = {},
) =>
  ({
    id,
    width: 1200,
    height: 800,
    mimeType: "image/jpeg",
    takenAt,
    uploadedAt: new Date("2026-01-03"),
    event: { id: album, name: `Album ${album}`, slug: album },
    ...extra,
  }) as unknown as MediaItem;
const items = [
  photo("1", "2025-01-02"),
  photo("2", "2025-01-01", "b", { width: 800, height: 1200 }),
];
const headers = (blocks: Blocks) =>
  blocks.filter((block) => block.type === "header");
const rowsOf = (blocks: Blocks) =>
  blocks.filter((block) => block.type === "row");

test("each day gets one line, naming the album only where it isn't obvious", () => {
  const options = { gap: 4, grouped: true };
  const inside = layoutBlocks(items, 1000, options);
  assert.equal(headers(inside.blocks).length, 2);
  assert.equal(headers(inside.blocks)[0].album, undefined);
  const all = layoutBlocks(items, 1000, { ...options, showAlbum: true });
  assert.equal(headers(all.blocks)[1].album?.name, "Album b");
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
  const rows = rowsOf(blocks);
  for (const [i, row] of rows.entries()) {
    const last = row.tiles.at(-1);
    if (last && i < rows.length - 1) {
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

test("upright photos stand two rows tall, whole, and nothing overlaps", () => {
  for (const width of [382, 752, 1424, 2540]) {
    for (let seed = 1; seed < 30; seed++) {
      const list = Array.from({ length: 50 }, (_, i) => {
        const pick = (i * seed * 7 + seed * i * i) % 5;
        const [w, h] = [
          [1200, 800],
          [800, 1200],
          [1600, 900],
          [1170, 2532],
          [1200, 900],
        ][pick];
        return photo(`${i}`, "2025-01-02", "a", { width: w, height: h });
      });
      const { blocks, height } = layoutBlocks(list, width, {
        gap: 4,
        grouped: false,
      });
      const tiles = rowsOf(blocks).flatMap((block) => block.tiles);
      assert.deepEqual(
        tiles.map((tile) => tile.item.id),
        list.map((item) => item.id),
      );
      for (const [i, a] of tiles.entries()) {
        const ratio = Number(a.item.width) / Number(a.item.height);
        assert.ok(Math.abs(a.w / a.h - ratio) < 0.001);
        assert.ok(a.x > -0.01 && a.x + a.w < width + 0.01);
        assert.ok(a.y + a.h < height + 0.01);
        for (const b of tiles.slice(i + 1)) {
          const apart =
            a.x + a.w <= b.x + 0.01 ||
            b.x + b.w <= a.x + 0.01 ||
            a.y + a.h <= b.y + 0.01 ||
            b.y + b.h <= a.y + 0.01;
          assert.ok(apart, `${width} ${seed}: ${a.item.id} on ${b.item.id}`);
        }
      }
    }
  }
});

test("short days share a line, and long ones get their own", () => {
  const list = [
    ...["a", "b"].map((id) => photo(id, "2025-01-09")),
    photo("c", "2025-01-08"),
    ...Array.from({ length: 9 }, (_, i) => photo(`long${i}`, "2025-01-07")),
    photo("d", "2025-01-06"),
  ];
  const { blocks } = layoutBlocks(list, 1400, { gap: 4, grouped: true });
  const [first, second, long, last] = headers(blocks);
  assert.equal(first.y, second.y);
  assert.ok(second.x >= first.x + first.w);
  assert.ok(second.x + second.w <= 1400.01);
  assert.ok(long.y > second.y && last.y > long.y);
  assert.deepEqual([long.x, last.x], [0, 0]);
  assert.equal(rowsOf(blocks)[0].tiles.length, 3);
  const shown = rowsOf(blocks).flatMap((row) => row.tiles);
  assert.deepEqual(
    shown.map((tile) => tile.item.id),
    list.map((item) => item.id),
  );
});

test("days next to each other never overlap, at any width", () => {
  const sizes = [1, 2, 1, 1, 3, 1, 6, 1, 1, 2, 1];
  const list = sizes.flatMap((count, day) =>
    Array.from({ length: count }, (_, i) =>
      photo(`${day}-${i}`, `2025-01-${30 - day}`, "a", {
        width: [1200, 800, 3000][(day + i) % 3],
        height: [800, 1200, 1000][(day + i) % 3],
      }),
    ),
  );
  for (let width = 300; width < 2600; width += 37) {
    const { blocks } = layoutBlocks(list, width, { gap: 4, grouped: true });
    const tiles = rowsOf(blocks).flatMap((row) => row.tiles);
    assert.equal(tiles.length, list.length);
    for (const row of rowsOf(blocks)) {
      for (const tile of row.tiles) assert.ok(tile.x + tile.w <= width + 0.01);
    }
    const names = headers(blocks);
    for (const [i, name] of names.entries()) {
      const next = names[i + 1];
      if (next?.y === name.y) assert.ok(next.x >= name.x + name.w);
    }
  }
});
