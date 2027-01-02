import { and, eq, isNull } from "drizzle-orm";
import { headers } from "next/headers";
import { hashApiKey } from "./api-key-hash";
import { getSession } from "./session";
import { db } from "@/server/db";
import { apiKeys, users } from "@/server/db/schema";
import { logger } from "@/server/logger";
import type { UserContext } from "./policy";
import { rateLimit } from "@/server/rate-limit";

export function getClientIpFromHeaders(
  headersList: Headers,
  fallback: string = "anonymous",
): string {
  // Vercel isn't Cloudflare: there, anyone can send cf-connecting-ip.
  const cfConnectingIp = headersList.get("cf-connecting-ip")?.trim();
  if (cfConnectingIp && !process.env.VERCEL) return cfConnectingIp;

  const xRealIp = headersList.get("x-real-ip")?.trim();
  if (xRealIp) return xRealIp;

  return fallback;
}

const RATE_LIMIT_MAX_REQUESTS = 5000;
const RATE_LIMIT_UPLOAD_MAX_REQUESTS = 1000;
const RATE_LIMIT_ADMIN_MAX_REQUESTS = 50000;
const RATE_LIMIT_ADMIN_UPLOAD_MAX_REQUESTS = 10000;
const RATE_LIMIT_WINDOW_SECONDS = 60 * 60; // 1 hour

export async function validateApiKey(requireUpload: boolean = false) {
  const headersList = await headers();
  const authHeader = headersList.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return null;
  }
  const key = authHeader.split(" ")[1];
  try {
    const apiKey = await db.query.apiKeys.findFirst({
      where: and(
        eq(apiKeys.key, hashApiKey(key)),
        eq(apiKeys.isRevoked, false),
      ),
      with: {
        user: {
          columns: {
            id: true,
            email: true,
            name: true,
            preferredName: true,
            handle: true,
            hackclubId: true,
            slackId: true,
            isGlobalAdmin: true,
            isBanned: true,
            deletedAt: true,
            storageLimit: true,
          },
        },
      },
    });
    if (!apiKey) {
      return null;
    }
    if (apiKey.user.isBanned || apiKey.user.deletedAt) {
      return null;
    }
    if (requireUpload && !apiKey.canUpload) {
      return null;
    }

    const isAdminApiKey = apiKey.isAdmin && apiKey.user.isGlobalAdmin;
    const limit = isAdminApiKey
      ? requireUpload
        ? RATE_LIMIT_ADMIN_UPLOAD_MAX_REQUESTS
        : RATE_LIMIT_ADMIN_MAX_REQUESTS
      : requireUpload
        ? RATE_LIMIT_UPLOAD_MAX_REQUESTS
        : RATE_LIMIT_MAX_REQUESTS;

    const rateLimitResult = await rateLimit(`api_key:${apiKey.id}`, {
      limit,
      window: RATE_LIMIT_WINDOW_SECONDS,
      failOpen: false,
    });

    if (!rateLimitResult.success) {
      return null;
    }

    db.update(apiKeys)
      .set({
        lastUsedAt: new Date(),
      })
      .where(eq(apiKeys.id, apiKey.id))
      .catch((err) => logger.error("Failed to update API key stats:", err));
    return {
      user: apiKey.user,
      apiKeyId: apiKey.id,
      apiKeyName: apiKey.name,
      isAdminApiKey,
    };
  } catch (error) {
    logger.error("Error validating API key:", error);
    return null;
  }
}
export async function validateAdminApiKey(requireUpload: boolean = false) {
  const auth = await validateApiKey(requireUpload);
  if (!auth?.isAdminApiKey || !auth.user.isGlobalAdmin) return null;
  return auth;
}
export function unauthorizedResponse() {
  return Response.json(
    {
      error: "Unauthorized",
      message: "Invalid, missing, or rate-limited API key",
    },
    { status: 401 },
  );
}
export async function getUserContext(): Promise<{
  user: UserContext | null;
  error?: Response;
}> {
  const session = await getSession();
  if (!session) {
    return {
      user: null,
      error: Response.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  const user = await db.query.users.findFirst({
    where: and(eq(users.id, session.id), isNull(users.deletedAt)),
    columns: {
      id: true,
      slackId: true,
      isGlobalAdmin: true,
      isBanned: true,
    },
    with: {
      seriesAdminRoles: {
        columns: { seriesId: true },
      },
      eventAdminRoles: {
        columns: { eventId: true },
      },
    },
  });
  if (!user) {
    return {
      user: null,
      error: Response.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  if (user.isBanned) {
    return {
      user: null,
      error: Response.json(
        { error: "Forbidden", message: "User is banned" },
        { status: 403 },
      ),
    };
  }
  return {
    user: {
      id: user.id,
      slackId: user.slackId,
      isGlobalAdmin: user.isGlobalAdmin,
      isBanned: user.isBanned || false,
      seriesAdmins: user.seriesAdminRoles,
      eventAdmins: user.eventAdminRoles,
    },
  };
}
