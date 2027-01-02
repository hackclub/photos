import { cleanUpFiles } from "@/features/admin/storage";
import { cronRoute } from "@/server/http";

export const maxDuration = 300;

export const GET = cronRoute("ghost-file-cleanup", 300, (request) =>
  cleanUpFiles({
    cursor: request.nextUrl.searchParams.get("cursor") ?? undefined,
    budgetMs: 240_000,
  }),
);
