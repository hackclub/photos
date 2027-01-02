import { publicRoute } from "@/server/http";
import { queries } from "@/server/queries";
import { runQuery } from "@/server/run-query";

/** Everything a browser reads. See `query()` in `src/lib/query.ts`. */
export const GET = publicRoute<{ name: string }>(
  "Query",
  async ({ request, params, viewer }) =>
    runQuery(queries, params.name, request, viewer),
);
