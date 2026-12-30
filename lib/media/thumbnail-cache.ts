import { getCache } from "@vercel/functions";
import { timeMediaStep } from "./timing";

const cache = getCache({ namespace: "photo-derivatives-v1" });
const TTL_SECONDS = 15 * 60;

// Called only after loading the current media row and checking access. Include
// the source in addition to the derivative key (which encodes the blur state).
export function thumbnailCacheKey(key: string, sourceKey: string) {
  return JSON.stringify([key, sourceKey]);
}

export async function getCachedThumbnail(key: string) {
  if (!process.env.VERCEL) return null;
  return timeMediaStep("thumbnail_cache_get", async () => {
    try {
      const value: unknown = await cache.get(key);
      return value === true || typeof value === "string" ? value : null;
    } catch {
      return null;
    }
  });
}

export async function cacheThumbnail(key: string, value: true | string) {
  if (!process.env.VERCEL) return;
  try {
    await cache.set(key, value, { ttl: TTL_SECONDS });
  } catch {
    // The object in storage remains authoritative if the cache is unavailable.
  }
}
