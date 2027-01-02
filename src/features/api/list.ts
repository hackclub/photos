import type { NextRequest } from "next/server";
import { z } from "zod";
import { ensure } from "@/server/errors";

/** `?page=2&limit=50`, and whatever else a list can be narrowed down with. */
export function parseList<T extends z.ZodRawShape>(
  request: NextRequest,
  maxLimit: number,
  extra: T,
) {
  const schema = z.object({
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    limit: z.coerce.number().int().min(1).max(maxLimit).default(20),
    ...extra,
  });
  const parsed = schema.safeParse(
    Object.fromEntries(request.nextUrl.searchParams),
  );
  ensure(
    parsed.success,
    parsed.error?.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ") ?? "",
  );
  const { page, limit } = parsed.data as { page: number; limit: number };
  return {
    ...(parsed.data as z.output<z.ZodObject<T>>),
    limit,
    offset: (page - 1) * limit,
    pagination: { page, limit },
  };
}

export async function parseBody<T extends z.ZodType>(
  request: Request,
  schema: T,
): Promise<z.output<T>> {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  ensure(
    parsed.success,
    parsed.error?.issues
      .map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`)
      .join("; ") ?? "",
  );
  return parsed.data;
}
