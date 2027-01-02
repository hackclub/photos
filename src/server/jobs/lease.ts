import { randomUUID } from "node:crypto";
import { and, eq, lte } from "drizzle-orm";
import { db } from "@/server/db";
import { jobLeases } from "@/server/db/schema";

export type JobLease = { release: () => Promise<void> };

/**
 * Acquire a cross-instance Postgres lease stored in `job_leases`.
 * Returns null when another invocation currently holds the lease.
 */
export async function acquireJobLease(
  name: string,
  seconds: number,
): Promise<JobLease | null> {
  const owner = randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + seconds * 1000);

  const acquired = await db
    .insert(jobLeases)
    .values({ name, owner, expiresAt })
    .onConflictDoUpdate({
      target: jobLeases.name,
      set: { owner, expiresAt },
      setWhere: lte(jobLeases.expiresAt, now),
    })
    .returning({ name: jobLeases.name });

  if (acquired.length === 0) return null;

  return {
    release: async () => {
      await db
        .delete(jobLeases)
        .where(and(eq(jobLeases.name, name), eq(jobLeases.owner, owner)))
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
  name: string,
  seconds: number,
  run: () => Promise<T>,
): Promise<{ acquired: true; value: T } | { acquired: false }> {
  const lease = await acquireJobLease(name, seconds);
  if (!lease) return { acquired: false };
  try {
    return { acquired: true, value: await run() };
  } finally {
    await lease.release();
  }
}
