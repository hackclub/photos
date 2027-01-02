import { getApiEvent } from "@/features/api/albums";
import { apiRoute } from "@/server/http";

export const GET = apiRoute<{ slug: string }>(
  "Reading an event",
  async ({ params, auth }) => ({ data: await getApiEvent(auth, params.slug) }),
);
