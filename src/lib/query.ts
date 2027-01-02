import type { z } from "zod";
import type { queries } from "@/server/queries";

type Queries = typeof queries;
export type QueryName = keyof Queries;
export type QueryInput<N extends QueryName> = z.input<Queries[N]["schema"]>;
export type Json<T> = T extends Date
  ? string
  : T extends (infer Item)[]
    ? Json<Item>[]
    : T extends object
      ? { [K in keyof T]: Json<T[K]> }
      : T;
export type QueryOutput<N extends QueryName> = Json<
  Awaited<ReturnType<Queries[N]["run"]>>
>;

class QueryError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function query<N extends QueryName>(
  name: N,
  ...[input, signal]: undefined extends QueryInput<N>
    ? [input?: QueryInput<N>, signal?: AbortSignal]
    : [input: QueryInput<N>, signal?: AbortSignal]
): Promise<QueryOutput<N>> {
  const search =
    input === undefined
      ? ""
      : `?${new URLSearchParams({ input: JSON.stringify(input) })}`;
  const response = await fetch(`/api/query/${String(name)}${search}`, {
    signal,
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new QueryError(body?.error ?? "That didn't work.", response.status);
  }
  return body;
}
