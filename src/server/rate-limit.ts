import { sql } from "drizzle-orm";
import { db } from "@/server/db";
import { rateLimitBuckets } from "@/server/db/schema";
import { logger } from "./logger";

export interface RateLimitConfig {
  limit: number;
  window: number;
  failOpen?: boolean;
}

function shouldFailOpen(config: RateLimitConfig): boolean {
  if (typeof config.failOpen === "boolean") return config.failOpen;
  return process.env.RATE_LIMIT_FAIL_OPEN === "true";
}

/**
 * Fixed-window rate limiter backed by `rate_limit_buckets`.
 * For high-volume public routes, prefer Vercel Firewall / WAF rate limiting
 * at the edge before requests invoke functions.
 * Expired rows are pruned by `/api/cron/derivatives`.
 */
export async function rateLimit(
  identifier: string,
  config: RateLimitConfig,
): Promise<{
  success: boolean;
  remaining: number;
  resetAt: number;
  backendAvailable: boolean;
}> {
  const nowMs = Date.now();
  const windowMs = Math.max(1000, config.window * 1000);
  const windowBucket = Math.floor(nowMs / windowMs);
  const computedResetAt = (windowBucket + 1) * windowMs;
  const expiresAt = new Date(computedResetAt);
  const key = `${identifier}:${windowBucket}`;

  try {
    const [row] = await db
      .insert(rateLimitBuckets)
      .values({ key, count: 1, expiresAt })
      .onConflictDoUpdate({
        target: rateLimitBuckets.key,
        set: {
          count: sql`${rateLimitBuckets.count} + 1`,
          expiresAt,
        },
      })
      .returning({ count: rateLimitBuckets.count });

    const count = Number(row?.count ?? 1);
    if (count > config.limit) {
      return {
        success: false,
        remaining: 0,
        resetAt: computedResetAt,
        backendAvailable: true,
      };
    }

    return {
      success: true,
      remaining: config.limit - count,
      resetAt: computedResetAt,
      backendAvailable: true,
    };
  } catch (err) {
    logger.error("[rate-limit] database error:", err);
    if (shouldFailOpen(config)) {
      return {
        success: true,
        remaining: config.limit,
        resetAt: computedResetAt,
        backendAvailable: false,
      };
    }
    return {
      success: false,
      remaining: 0,
      resetAt: computedResetAt,
      backendAvailable: false,
    };
  }
}
