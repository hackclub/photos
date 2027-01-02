import { appQueries } from "@/features/app/api";
import { publicRoute } from "@/server/http";
import { runQuery } from "@/server/run-query";

export const GET = publicRoute<{ name: string }>(
  "App query",
  async ({ request, params, viewer }) =>
    runQuery(appQueries, params.name, request, viewer),
);
