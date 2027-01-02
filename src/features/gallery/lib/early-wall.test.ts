import assert from "node:assert/strict";
import test from "node:test";
import { quirk, spring } from "@/components/motion/flights";
import type { MediaItem } from "@/lib/media-types";
import { earlyItems, earlyScript, placeEarly } from "./early-wall";
import {
  arrange,
  arrangeDays,
  HEADER_HEIGHT,
  layoutBlocks,
  targetRowHeight,
} from "./layout";
import { PHOTO_SIZES } from "./photo-size";

/** Where each day ends. Short ones and long ones. */
const DAYS = [2, 3, 12, 13, 15, 24, 25, 40, 41, 60];
const items = Array.from({ length: 60 }, (_, i) => ({
  id: `photo-${i}`,
  width: [1200, 800, 3000, 1000][i % 4],
  height: [800, 1200, 1000, 1000][i % 4],
  mimeType: "image/jpeg",
  thumbnailUrl: `/s/${i}`,
  thumbnailLargeUrl: `/t/${i}`,
  uploadedAt: new Date("2026-01-03"),
  takenAt: new Date(Date.UTC(2025, 0, 30 - DAYS.findIndex((end) => i < end))),
  event: {
    id: `a${DAYS.findIndex((end) => i < end)}`,
    name: "</script>",
    slug: "a",
  },
})) as unknown as MediaItem[];

type Fake = {
  dataset: Record<string, string>;
  style: { cssText: string };
  children: Fake[];
};
function fake(): Fake & Record<string, unknown> {
  const children: Fake[] = [];
  return {
    dataset: {},
    style: { cssText: "" },
    children,
    appendChild: (child: Fake) => children.push(child),
    animate: () => {},
  };
}

function place(width: number, tall: number, list: MediaItem[], setup = {}) {
  const early = earlyItems(list, { grouped: true, showAlbum: true });
  const box = {
    ...fake(),
    isConnected: true,
    clientWidth: width,
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
  };
  Object.assign(globalThis, {
    window: { innerWidth: width, innerHeight: tall },
    document: { createElement: fake, documentElement: { dataset: {} } },
    Image: fake,
    matchMedia: () => ({ matches: false }),
    localStorage: { getItem: () => null },
  });
  placeEarly(
    box as unknown as HTMLElement,
    {
      items: early,
      more: early.length < list.length,
      gap: 4,
      header: HEADER_HEIGHT,
      sizes: PHOTO_SIZES,
      ...setup,
    },
    { arrange, arrangeDays, target: targetRowHeight, spring, quirk },
  );
  return box.children.filter((child) => child.dataset.early);
}

for (const [width, tall] of [
  [382, 844],
  [752, 1024],
  [1424, 900],
  [2540, 1400],
]) {
  test(`early photos are where the wall will put them (${width}px)`, () => {
    const { blocks } = layoutBlocks(items, width, {
      gap: 4,
      grouped: true,
      showAlbum: true,
    });
    const spots = new Map(
      blocks.flatMap((block) =>
        block.type === "row"
          ? block.tiles.map((tile) => [
              tile.item.id,
              `left:${tile.x}px;top:${tile.y}px;width:${tile.w}px;height:${tile.h}px`,
            ])
          : [],
      ) as [string, string][],
    );
    const tiles = place(width, tall, items);
    assert.ok(tiles.length > 5);
    for (const tile of tiles) {
      const spot = spots.get(tile.dataset.early);
      assert.ok(spot && tile.style.cssText.includes(spot), tile.dataset.early);
    }
  });
}

test("a short list is placed to the end", () => {
  assert.equal(place(1424, 900, items.slice(0, 7)).length, 7);
});

test("the script can't be broken out of", () => {
  const html = earlyScript(
    earlyItems(items, { grouped: true, showAlbum: true }),
    4,
  );
  assert.equal(html.split("</script>").length, 2);
});
