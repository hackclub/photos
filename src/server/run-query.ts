import type { NextRequest } from "next/server";
import type { z } from "zod";
import type { Viewer } from "./auth/viewer";
import { ensure, fail } from "./errors";
import { noStore } from "./http";
import type { QueryDefinition } from "./query";

/** Answers `GET …/name?input={json}` from one of these. */
export async function runQuery(
  queries: Record<string, QueryDefinition<any, unknown>>,
  name: string,
  request: NextRequest,
  viewer: Viewer | null,
) {
  ensure(Object.hasOwn(queries, name), "Not found", 404);
  const { schema, run } = queries[name];
  const raw = request.nextUrl.searchParams.get("input");
  let input: unknown;
  try {
    input = (schema as z.ZodType).parse(raw ? JSON.parse(raw) : undefined);
  } catch {
    fail("Invalid input");
  }
  return Response.json((await run(viewer, input)) ?? null, {
    headers: noStore,
  });
}
