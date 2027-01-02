import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { numberEnv, requireEnv } from "@/server/env";
import * as schema from "./schema";

const isBuild = process.env.NEXT_PHASE === "phase-production-build";
const globals = globalThis as { photosDb?: postgres.Sql };

globals.photosDb ??= postgres(
  isBuild ? "postgres://build@localhost/build" : requireEnv("DATABASE_URL"),
  {
    max: numberEnv("DATABASE_MAX_CONNECTIONS", {
      fallback: 40,
      min: 1,
      max: 100,
    }),
    // Dates go into `timestamp` columns, so the server has to pick their type.
    infer: true,
    prepare: false,
    connect_timeout: 10,
    idle_timeout: 30,
    max_lifetime: 30 * 60,
    connection: {
      statement_timeout: 120_000,
      idle_in_transaction_session_timeout: 60_000,
    },
  },
);

export const db = drizzle(globals.photosDb, { schema });
