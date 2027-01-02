import { expect, test } from "bun:test";
import { createPace } from "./pace";

test("climbs while it gets faster, and stops at the most", () => {
  const pace = createPace(40);
  for (let speed = 1; speed < 2000; speed *= 2) pace.sample(speed, pace.limit);
  expect(pace.limit).toBe(40);
});

test("stays put when more uploads don't help", () => {
  const pace = createPace(40);
  pace.sample(100, 10);
  const { limit } = pace;
  pace.sample(104, limit);
  expect(pace.limit).toBe(limit);
});

test("says nothing about the limit when it isn't reached", () => {
  const pace = createPace(40);
  pace.sample(1000, 2);
  expect(pace.limit).toBe(10);
});

test("backs off when it slows down or fails, but never stops", () => {
  const pace = createPace(40);
  pace.sample(100, 10);
  pace.sample(10, pace.limit);
  expect(pace.limit).toBeLessThan(14);
  for (let i = 0; i < 10; i++) pace.failed();
  expect(pace.limit).toBe(3);
});

test("a small device starts small", () => {
  expect(createPace(3).limit).toBe(3);
});
