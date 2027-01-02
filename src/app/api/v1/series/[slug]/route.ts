import { getApiSeries } from "@/features/api/albums";
import { apiRoute } from "@/server/http";

export const GET = apiRoute<{ slug: string }>(
  "Reading a series",
  async ({ params, auth }) => ({ data: await getApiSeries(auth, params.slug) }),
);
