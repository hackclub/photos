import { z } from "zod";
import { getViewer, type Viewer } from "./auth/viewer";
import { AppError, ensure } from "./errors";
import { logger } from "./logger";

type Args = readonly z.ZodType[];
type Inputs<A extends Args> = { [K in keyof A]: z.input<A[K]> };
type Outputs<A extends Args> = { [K in keyof A]: z.output<A[K]> };
/** Parameters from the end that accept `undefined` may be left out. */
type Loose<T extends readonly unknown[]> = T extends readonly [
  ...infer Rest,
  infer Last,
]
  ? undefined extends Last
    ? T | Loose<Rest>
    : T
  : T;

type Data = object | undefined;
// biome-ignore lint/suspicious/noConfusingVoidType: handlers may return nothing
type Returned = Data | void;
type Fields<T> = T extends object ? T : unknown;

/** Reading a field without checking `success` first gives `undefined`. */
export type ActionResult<T = object> =
  | ({ success: true; error?: undefined } & Fields<T>)
  | ({ success: false; error: string } & {
      [K in keyof Fields<T>]?: undefined;
    });

type Action<A extends Args, T> = (
  ...args: Loose<Inputs<A>>
) => Promise<ActionResult<T>>;

/**
 * Anyone can call a server action with anything, so every argument is parsed,
 * and only an `AppError` tells the caller what went wrong.
 */
function makeAction<V extends Viewer | null>(
  authorize: (viewer: Viewer | null) => V,
) {
  return <const A extends Args, T extends Returned>(
    label: string,
    schemas: A,
    handler: (viewer: V, ...args: Outputs<A>) => Promise<T>,
  ): Action<A, T> =>
    async (...args) => {
      try {
        const viewer = authorize(await getViewer());
        const input = z
          .tuple(schemas as unknown as [z.ZodType])
          .parse(schemas.map((_, index) => (args as unknown[])[index]));
        const data = await handler(viewer, ...(input as Outputs<A>));
        return { success: true, ...data } as ActionResult<T>;
      } catch (error) {
        const refuse = (message: string) =>
          ({ success: false, error: message }) as ActionResult<T>;
        if (error instanceof AppError) return refuse(error.message);
        if (error instanceof z.ZodError) {
          return refuse(error.issues[0]?.message ?? "Invalid input");
        }
        logger.error(label, error);
        return refuse(label);
      }
    };
}

export const publicAction = makeAction((viewer) => viewer);

export const userAction = makeAction((viewer) => {
  ensure(viewer && !viewer.isBanned, "Unauthorized");
  return viewer;
});

export const adminAction = makeAction((viewer) => {
  ensure(viewer && !viewer.isBanned, "Unauthorized");
  ensure(viewer.isGlobalAdmin, "Forbidden");
  return viewer;
});

export const id = z.uuid({ error: "Invalid ID" });
export const ids = (max: number) => z.array(id).max(max);
