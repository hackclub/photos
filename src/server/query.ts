import { z } from "zod";
import type { Viewer } from "./auth/viewer";
import { ensure } from "./errors";

/** Something a page reads. Called on the server, or with `query()` in a browser. */
export type Query<Input, Output> = (
  viewer: Viewer | null,
  input: Input,
) => Promise<Output>;

export type QueryDefinition<Schema extends z.ZodType, Output> = {
  schema: Schema;
  run: Query<z.output<Schema>, Output>;
};

export const defineQuery = <Schema extends z.ZodType, Output>(
  schema: Schema,
  run: Query<z.output<Schema>, Output>,
): QueryDefinition<Schema, Output> => ({ schema, run });

export const defineUserQuery = <Schema extends z.ZodType, Output>(
  schema: Schema,
  run: (viewer: Viewer, input: z.output<Schema>) => Promise<Output>,
) =>
  defineQuery(schema, async (viewer, input) => {
    ensure(viewer && !viewer.isBanned, "Unauthorized", 401);
    return run(viewer, input);
  });

export const defineAdminQuery = <Schema extends z.ZodType, Output>(
  schema: Schema,
  run: (viewer: Viewer, input: z.output<Schema>) => Promise<Output>,
) =>
  defineUserQuery(schema, async (viewer, input) => {
    ensure(viewer.isGlobalAdmin, "Forbidden", 403);
    return run(viewer, input);
  });

export const nothing = z.undefined();
export const searchText = z.string().trim().max(200);

export const escapeLike = (text: string) => text.replace(/[\\%_]/g, "\\$&");

/** For pages that don't exist, or not for this person. */
export const found = async <T>(wanted: Promise<T | null>) => {
  const result = await wanted;
  ensure(result, "Not found", 404);
  return result;
};
