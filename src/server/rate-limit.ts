import { sql } from "drizzle-orm";
import { db } from "@/server/db";
import { rateLimitBuckets } from "@/server/db/schema";
import { AppError, fail } from "@/server/errors";
import { logger } from "@/server/logger";

type Options = {
  limit: number;
  /** In seconds. */
  window: number;
  message?: string | ((minutesLeft: number) => string);
};

/**
 * Fixed windows in Postgres. Throws when the limit is reached, or when the
 * database can't tell. Expired rows are removed by the derivatives cron.
 */
export async function enforceRateLimit(
  name: string,
  { limit, window, message = "Too many requests. Try again later." }: Options,
) {
  const windowMs = window * 1000;
  const bucket = Math.floor(Date.now() / windowMs);
  const expiresAt = new Date((bucket + 1) * windowMs);
  let count: number;
  try {
    const [row] = await db
      .insert(rateLimitBuckets)
      .values({ key: `${name}:${bucket}`, count: 1, expiresAt })
      .onConflictDoUpdate({
        target: rateLimitBuckets.key,
        set: { count: sql`${rateLimitBuckets.count} + 1` },
      })
      .returning({ count: rateLimitBuckets.count });
    count = row.count;
  } catch (error) {
    logger.error("Rate limit check failed", error);
    if (process.env.RATE_LIMIT_FAIL_OPEN === "true") return;
    fail("This isn't working right now. Try again later.", 503);
  }
  if (count <= limit) return;
  const minutes = Math.ceil((expiresAt.getTime() - Date.now()) / 60_000);
  throw new AppError(
    typeof message === "string" ? message : message(minutes),
    429,
  );
}

/** Who to count a request against when nobody is signed in. */
export function clientIp(headers: Headers) {
  // Vercel isn't Cloudflare: there, anyone can send cf-connecting-ip.
  const cloudflare = process.env.VERCEL
    ? null
    : headers.get("cf-connecting-ip")?.trim();
  return cloudflare || headers.get("x-real-ip")?.trim() || "anonymous";
}
