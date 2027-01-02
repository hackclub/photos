import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import journal from "../drizzle/meta/_journal.json";

const url = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
if (!url) throw new Error("MIGRATION_DATABASE_URL or DATABASE_URL is missing");

const LOCK = [2147483647, 2147483646];
const WAIT_MS = Number(process.env.MIGRATION_LOCK_WAIT_MS ?? 60_000);
const migrationsFolder = process.env.MIGRATIONS_DIR ?? "drizzle";

const sql = postgres(url, { max: 1, prepare: false, connect_timeout: 20 });

/** Not pg_advisory_lock(): a forgotten session would block deploys forever. */
async function takeLock() {
  const deadline = Date.now() + WAIT_MS;
  do {
    const [{ locked }] =
      await sql`select pg_try_advisory_lock(${LOCK[0]}, ${LOCK[1]}) as locked`;
    if (locked) return true;
    await Bun.sleep(2000);
  } while (Date.now() < deadline);
  return false;
}

async function isUpToDate() {
  const [{ applied }] =
    await sql`select count(*)::int as applied from drizzle.__drizzle_migrations`;
  return applied >= journal.entries.length;
}

try {
  await sql`set statement_timeout = 30000`;
  if (await takeLock()) {
    await sql`set statement_timeout = 0`;
    await migrate(drizzle(sql), { migrationsFolder });
    await sql`select pg_advisory_unlock(${LOCK[0]}, ${LOCK[1]})`;
    console.log("The database is up to date.");
  } else if (await isUpToDate()) {
    console.warn("Someone else has the migration lock, but nothing is new.");
  } else {
    throw new Error(
      "Another session has the migration lock. End it (see pg_locks and pg_stat_activity), then deploy again.",
    );
  }
} finally {
  await sql.end({ timeout: 5 });
}
