import { randomUUID } from "node:crypto";

type LockStore = {
  set(
    key: string,
    value: string,
    mode: "EX",
    seconds: number,
    condition: "NX",
  ): Promise<unknown>;
  eval(...args: any[]): Promise<unknown>;
};

export type JobLease = { release: () => Promise<void> };

/**
 * Acquire a cross-instance lease. Returns null when another invocation holds it.
 * Store failures throw: scheduled and destructive jobs must fail closed.
 */
export async function acquireJobLease(
  store: LockStore | null,
  name: string,
  seconds: number,
): Promise<JobLease | null> {
  if (!store) throw new Error("REDIS_URL is required for scheduled jobs");
  const key = `jobs:${name}`;
  const owner = randomUUID();
  const acquired = await store.set(key, owner, "EX", seconds, "NX");
  if (acquired !== "OK") return null;
  return {
    release: async () => {
      await store
        .eval(
          "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end",
          1,
          key,
          owner,
        )
        .catch(() => undefined);
    },
  };
}

/**
 * Cron deliveries can overlap or repeat. Only the lease holder runs the job;
 * the lease is released by its owner so an expired lock can never be removed
 * after another invocation acquires it.
 */
export async function withJobLease<T>(
  store: LockStore | null,
  name: string,
  seconds: number,
  run: () => Promise<T>,
): Promise<{ acquired: true; value: T } | { acquired: false }> {
  const lease = await acquireJobLease(store, name, seconds);
  if (!lease) return { acquired: false };
  try {
    return { acquired: true, value: await run() };
  } finally {
    await lease.release();
  }
}
