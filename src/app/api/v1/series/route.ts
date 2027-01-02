import { listApiSeries } from "@/features/api/albums";
import { parseList } from "@/features/api/list";
import { apiRoute } from "@/server/http";

export const GET = apiRoute("Listing series", async ({ request, auth }) => {
  const query = parseList(request, 50, {});
  return {
    data: await listApiSeries(auth, query),
    pagination: query.pagination,
  };
});
