import { getCache } from "@vercel/functions";

const TTL_SECONDS = 15 * 60;
const cache = getCache({ namespace: "thumbnails-v2" });

/** Vercel's cache in this region. It may forget things; storage never does. */
export async function readCached(key: string) {
  if (!process.env.VERCEL) return null;
  const value = await cache.get(key).catch(() => null);
  return typeof value === "string" ? value : null;
}

export async function writeCached(key: string, value: string) {
  if (!process.env.VERCEL) return;
  await cache.set(key, value, { ttl: TTL_SECONDS }).catch(() => undefined);
}
