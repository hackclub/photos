import type { z } from "zod";
import { ensure, fail } from "@/server/errors";
import { noStore, publicRoute } from "@/server/http";
import { queries } from "@/server/queries";

/** Everything a browser reads. See `query()` in `src/lib/query.ts`. */
export const GET = publicRoute<{ name: string }>(
  "Query",
  async ({ request, params, viewer }) => {
    ensure(Object.hasOwn(queries, params.name), "Not found", 404);
    const { schema, run } = queries[params.name as keyof typeof queries];
    const raw = request.nextUrl.searchParams.get("input");
    let input: unknown;
    try {
      input = (schema as z.ZodType).parse(raw ? JSON.parse(raw) : undefined);
    } catch {
      fail("Invalid input");
    }
    const result = await run(viewer, input as never);
    return Response.json(result ?? null, { headers: noStore });
  },
);
