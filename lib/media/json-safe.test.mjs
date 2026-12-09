import assert from "node:assert/strict";
import test from "node:test";
import { stripJsonUnsafe } from "./json-safe.ts";

test("NUL characters and lone surrogates are removed everywhere", () => {
  const out = stripJsonUnsafe({
    ApplicationRecordVersion: "\u0000\u0004",
    nested: [{ "k\u0000ey": "a\u0000b" }],
    lone: "x\uD800y",
    emoji: "ok 😀",
    n: 5,
    d: null,
  });
  assert.equal(out.ApplicationRecordVersion, "\u0004");
  assert.deepEqual(out.nested, [{ key: "ab" }]);
  assert.equal(out.lone, "xy");
  assert.equal(out.emoji, "ok 😀");
  assert.equal(out.n, 5);
  assert.equal(out.d, null);
  assert.ok(!JSON.stringify(out).includes("\\u0000"));
});
