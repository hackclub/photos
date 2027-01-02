import assert from "node:assert/strict";
import test from "node:test";
import { isMissingObject } from "./storage-errors.ts";

test("only actual missing-object errors trigger image regeneration", () => {
  assert.equal(isMissingObject({ $metadata: { httpStatusCode: 404 } }), true);
  assert.equal(isMissingObject({ name: "NoSuchKey" }), true);
  for (const error of [
    { $metadata: { httpStatusCode: 403 } },
    { $metadata: { httpStatusCode: 500 } },
    { $metadata: { httpStatusCode: 304 } },
    new Error("timeout"),
    null,
  ])
    assert.equal(isMissingObject(error), false);
});
