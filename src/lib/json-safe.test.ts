import { expect, test } from "bun:test";
import { toSafeJson } from "./json-safe";

test("removes NUL characters and lone surrogates everywhere", () => {
  const clean = toSafeJson({
    version: "\u0000\u0004",
    nested: [{ "k\u0000ey": "a\u0000b" }],
    lone: "x\uD800y",
    emoji: "ok 😀",
  });
  expect(clean).toEqual({
    version: "\u0004",
    nested: [{ key: "ab" }],
    lone: "xy",
    emoji: "ok 😀",
  });
});

test("keeps only what JSON can hold", () => {
  expect(
    toSafeJson({
      at: new Date(0),
      broken: new Date(Number.NaN),
      big: 5n,
      gone: undefined,
      none: null,
    }),
  ).toEqual({ at: "1970-01-01T00:00:00.000Z", big: "5", none: null });
});
