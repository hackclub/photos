import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { inBackground } from "@/server/background";
import { db } from "@/server/db";
import { apiKeys } from "@/server/db/schema";
import { ensure } from "@/server/errors";
import { enforceRateLimit } from "@/server/rate-limit";
import { getViewerById, type Viewer } from "./viewer";

export type ApiKeyAuth = {
  viewer: Viewer;
  keyId: string;
  keyName: string | null;
  /** An admin key only counts while its owner is a global admin. */
  isAdmin: boolean;
};

const HOUR = 60 * 60;

/** Keys are long and random, so a plain fast hash is enough. */
export const hashApiKey = (key: string) =>
  createHash("sha256").update(key).digest("hex");

export async function authenticateApiKey(
  headers: Headers,
  { upload = false } = {},
): Promise<ApiKeyAuth> {
  const key = /^Bearer (\S+)$/.exec(headers.get("authorization") ?? "")?.[1];
  ensure(key, "Missing API key", 401);

  const row = await db.query.apiKeys.findFirst({
    where: and(eq(apiKeys.key, hashApiKey(key)), eq(apiKeys.isRevoked, false)),
  });
  const viewer = row && (await getViewerById(row.userId));
  ensure(viewer && !viewer.isBanned, "Invalid API key", 401);
  ensure(!upload || row.canUpload, "This API key can't upload", 403);

  const isAdmin = row.isAdmin && viewer.isGlobalAdmin;
  await enforceRateLimit(`api_key:${row.id}`, {
    limit: (upload ? 1_000 : 5_000) * (isAdmin ? 10 : 1),
    window: HOUR,
  });

  inBackground("Updating API key usage", () =>
    db
      .update(apiKeys)
      .set({ lastUsedAt: new Date() })
      .where(eq(apiKeys.id, row.id)),
  );
  return { viewer, keyId: row.id, keyName: row.name, isAdmin };
}
