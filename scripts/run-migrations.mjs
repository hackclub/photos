import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const migrationUrl =
  process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;

if (!migrationUrl) {
  throw new Error(
    "MIGRATION_DATABASE_URL or DATABASE_URL is required to run migrations",
  );
}

const client = postgres(migrationUrl, {
  max: 1,
  infer: true,
  prepare: false,
  connect_timeout: 20,
});
const migrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url));
const migrationLock = [2147483647, 2147483646];
const LOCK_WAIT_MS = Number(process.env.MIGRATION_LOCK_WAIT_MS ?? 60_000);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Waits for the migration lock for a bounded time. A blocking
 * pg_advisory_lock() hangs the whole deploy forever when another session (for
 * example one left behind through a connection pooler) still holds it.
 */
async function acquireLock() {
  const deadline = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    const [row] = await client`
      SELECT pg_try_advisory_lock(${migrationLock[0]}, ${migrationLock[1]}) AS locked
    `;
    if (row.locked) return true;
    if (Date.now() >= deadline) return false;
    await sleep(2_000);
  }
}

async function hasPendingMigrations() {
  const journal = JSON.parse(
    readFileSync(`${migrationsFolder}/meta/_journal.json`, "utf8"),
  );
  const [row] = await client`
    SELECT count(*)::int AS applied FROM drizzle.__drizzle_migrations
  `;
  return journal.entries.length > row.applied;
}

let locked = false;
try {
  await client`SET statement_timeout = 30000`;
  locked = await acquireLock();
  if (!locked) {
    // Someone else holds the lock. If there is nothing to apply, running
    // concurrently is impossible to get wrong, so do not block the deploy.
    if (await hasPendingMigrations()) {
      throw new Error(
        `Could not get the migration lock within ${LOCK_WAIT_MS / 1000}s and migrations are pending. ` +
          "Another session holds the advisory lock; end it (pg_locks / pg_stat_activity) and redeploy.",
      );
    }
    console.warn(
      "Migration lock is held by another session, but no migrations are pending; continuing.",
    );
  } else {
    await client`SET statement_timeout = 0`;
    const db = drizzle(client);
    await migrate(db, { migrationsFolder });
  }
} finally {
  if (locked) {
    await client`
      SELECT pg_advisory_unlock(${migrationLock[0]}, ${migrationLock[1]})
    `.catch(() => {});
  }
  await client.end({ timeout: 5 }).catch(() => {});
}
