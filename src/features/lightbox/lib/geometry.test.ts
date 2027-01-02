import { expect, test } from "bun:test";
import type { MediaItem } from "@/lib/media-types";
import { approach, fitInto, moveOnto, slidesAround } from "./geometry";

const photo = (width: number, height: number) =>
  ({ width, height, mimeType: "image/jpeg" }) as MediaItem;

test("a photo fits its box both ways, in the middle", () => {
  const box = { x: 0, y: 50, w: 400, h: 400 };
  expect(fitInto(photo(200, 100), box)).toEqual({
    x: 0,
    y: 150,
    w: 400,
    h: 200,
  });
  expect(fitInto(photo(100, 200), box)).toEqual({
    x: 100,
    y: 50,
    w: 200,
    h: 400,
  });
});

test("moving a photo onto itself does nothing", () => {
  const spot = { x: 20, y: 30, w: 100, h: 80 };
  expect(moveOnto(spot, spot, { w: 500, h: 500 })).toBe(
    "translate(0px, 0px) scale(1)",
  );
});

test("the rail always arrives, however slow the frames are", () => {
  for (const elapsed of [4, 16, 120]) {
    let position = 0;
    let frames = 0;
    while (position !== 3 && frames++ < 1000) {
      position = approach(position, 3, elapsed);
    }
    expect(position).toBe(3);
  }
});

test("only a few slides exist, and never ones that don't", () => {
  expect(slidesAround(0, 0, 500).sort()).toEqual([0, 1]);
  expect(slidesAround(2.5, 499, 500)).toContain(499);
  expect(slidesAround(2.5, 499, 500).length).toBeLessThanOrEqual(7);
  expect(slidesAround(0, 0, 0)).toEqual([]);
});
