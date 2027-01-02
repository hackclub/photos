import { unstable_rethrow } from "next/navigation";
import type { NextRequest } from "next/server";
import { isUuid } from "@/lib/uuid";
import { type ApiKeyAuth, authenticateApiKey } from "./auth/api-key";
import { getViewer, type Viewer } from "./auth/viewer";
import { AppError, ensure, fail } from "./errors";
import { withJobLease } from "./jobs/lease";
import { logger } from "./logger";

type Result = Response | object;
type Context<P> = { params: Promise<P> };
type Input<P> = { request: NextRequest; params: P };

const respond = (result: Result) =>
  result instanceof Response ? result : Response.json(result);

export const noStore = { "Cache-Control": "private, no-store" };

/** Handlers return JSON data or a Response. Only an `AppError` reaches the caller. */
function makeRoute<Auth extends object>(
  authorize: (request: NextRequest) => Promise<Auth>,
) {
  return <P = object>(
    label: string,
    handler: (input: Input<P> & Auth) => Promise<Result>,
  ) =>
    async (request: NextRequest, context: Context<P>): Promise<Response> => {
      try {
        const auth = await authorize(request);
        const params = await context.params;
        const { id } = (params ?? {}) as { id?: string };
        ensure(id === undefined || isUuid(id), "Not found", 404);
        return respond(await handler({ request, params, ...auth }));
      } catch (error) {
        unstable_rethrow(error);
        if (error instanceof AppError) {
          return Response.json(
            { error: error.message, ...error.details },
            { status: error.status, headers: noStore },
          );
        }
        logger.error(`${label} failed`, error);
        return Response.json(
          { error: "That didn't work. Try again?" },
          { status: 500, headers: noStore },
        );
      }
    };
}

export const publicRoute = makeRoute<{ viewer: Viewer | null }>(async () => ({
  viewer: await getViewer(),
}));

export const userRoute = makeRoute<{ viewer: Viewer }>(async () => {
  const viewer = await getViewer();
  ensure(viewer, "Unauthorized", 401);
  ensure(!viewer.isBanned, "Forbidden", 403);
  return { viewer };
});

/** `/api/v1`: a normal key reads what is public, an admin key reads everything. */
export const apiRoute = makeRoute<{ auth: ApiKeyAuth }>(async (request) => ({
  auth: await authenticateApiKey(request.headers),
}));

export const apiUploadRoute = makeRoute<{ auth: ApiKeyAuth }>(
  async (request) => ({
    auth: await authenticateApiKey(request.headers, { upload: true }),
  }),
);

export const apiAdminRoute = makeRoute<{ auth: ApiKeyAuth }>(
  async (request) => {
    const auth = await authenticateApiKey(request.headers);
    ensure(auth.isAdmin, "An admin API key is required", 403);
    return { auth };
  },
);

/** Deliveries can overlap or repeat, so only whoever holds the lease runs. */
export const cronRoute = (
  name: string,
  leaseSeconds: number,
  run: (request: NextRequest) => Promise<object>,
) =>
  makeRoute(async (request) => {
    const secret = process.env.CRON_SECRET;
    ensure(
      secret && request.headers.get("authorization") === `Bearer ${secret}`,
      "Unauthorized",
      401,
    );
    return {};
  })(name, async ({ request }) => {
    const result = await withJobLease(name, leaseSeconds, () => run(request));
    return result.acquired ? result.value : { skipped: "already-running" };
  });

export async function readJson<T>(request: Request): Promise<Partial<T>> {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    fail("Invalid request body");
  }
  return body;
}
