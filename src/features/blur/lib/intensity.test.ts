import { expect, test } from "bun:test";
import { suggestIntensity } from "./intensity";

const photo = { width: 4000, height: 3000 };
const spot = (size: number) => ({ x: 0, y: 0, width: size, height: size });

test("bigger faces need more", () => {
  const [small, medium, big] = [0.02, 0.1, 0.5].map((size) =>
    suggestIntensity([spot(size)], photo),
  );
  expect(small).toBeLessThan(medium);
  expect(medium).toBeLessThan(big);
});

test("stays within what the server takes, and goes by the biggest one", () => {
  expect(suggestIntensity([], photo)).toBe(8);
  expect(suggestIntensity([spot(0.001)], photo)).toBe(4);
  expect(suggestIntensity([spot(0.01), spot(1)], photo)).toBe(16);
});
