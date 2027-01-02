import { appActions } from "@/features/app/api";
import { readAppToken } from "@/server/auth/app-session";
import { ensure } from "@/server/errors";
import { noStore, publicRoute, readJson } from "@/server/http";

export const maxDuration = 300;

type AnyAction = (
  ...args: unknown[]
) => Promise<{ success: boolean; error?: string }>;

/** `{ args: [...] }`, the same as calling the action. Each one checks them. */
export const POST = publicRoute<{ name: string }>(
  "App action",
  async ({ request, params }) => {
    // Never with a cookie, or any website could do things as you.
    ensure(readAppToken(request.headers), "Unauthorized", 401);
    ensure(Object.hasOwn(appActions, params.name), "Not found", 404);
    const { args } = await readJson<{ args: unknown[] }>(request);
    ensure(Array.isArray(args), "Invalid input");
    const action = appActions[params.name as keyof typeof appActions];
    const { success, ...result } = await (action as AnyAction)(...args);
    return Response.json(result, {
      status: success ? 200 : result.error === "Unauthorized" ? 401 : 422,
      headers: noStore,
    });
  },
);
