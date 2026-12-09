import assert from "node:assert/strict";
import test from "node:test";
import { withJobLease } from "./lease.ts";

function store() {
  const keys = new Map();
  return {
    keys,
    async set(key, value) {
      if (keys.has(key)) return null;
      keys.set(key, value);
      return "OK";
    },
    async eval(_script, _count, key, owner) {
      if (keys.get(key) !== owner) return 0;
      keys.delete(key);
      return 1;
    },
  };
}

test("overlapping invocations run only once and release their lease", async () => {
  const redis = store();
  let release;
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  const first = withJobLease(redis, "test", 60, () => pending);
  const second = await withJobLease(redis, "test", 60, async () =>
    assert.fail("overlap"),
  );
  assert.deepEqual(second, { acquired: false });
  release("done");
  assert.deepEqual(await first, { acquired: true, value: "done" });
  assert.equal(redis.keys.size, 0);
});

test("failure releases the lease but never deletes a replacement owner's lock", async () => {
  const redis = store();
  await assert.rejects(
    withJobLease(redis, "test", 60, async () => {
      throw new Error("failed");
    }),
    /failed/,
  );
  assert.equal(redis.keys.size, 0);
  await withJobLease(redis, "test", 60, async () => {
    redis.keys.set("jobs:test", "replacement");
  });
  assert.equal(redis.keys.get("jobs:test"), "replacement");
});

test("an unavailable lock store fails closed without running the job", async () => {
  let called = false;
  await assert.rejects(
    withJobLease(
      {
        async set() {
          throw new Error("offline");
        },
        async eval() {
          assert.fail("no acquired lease");
        },
      },
      "test",
      60,
      async () => {
        called = true;
      },
    ),
    /offline/,
  );
  assert.equal(called, false);
});
