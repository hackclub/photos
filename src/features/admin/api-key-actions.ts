"use server";
import { desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { auditLog } from "@/server/audit";
import { getSession } from "@/server/auth/session";
import { db } from "@/server/db";
import { apiKeys } from "@/server/db/schema";
import { logger } from "@/server/logger";
import { getUserContext } from "@/server/auth/policy";
import { getUserDisplayName, toPublicUser } from "@/lib/user-display";
export async function listAllApiKeys() {
  try {
    const session = await getSession();
    const user = await getUserContext(session?.id);
    if (!user?.isGlobalAdmin) {
      return { success: false, error: "Unauthorized" };
    }
    const keys = await db.query.apiKeys.findMany({
      orderBy: [desc(apiKeys.createdAt)],
      columns: {
        id: true,
        userId: true,
        name: true,
        note: true,
        canUpload: true,
        isAdmin: true,
        isRevoked: true,
        lastUsedAt: true,
        createdAt: true,
      },
      with: {
        user: {
          columns: {
            id: true,
            preferredName: true,
            handle: true,
            slackId: true,
          },
        },
      },
    });
    return {
      success: true,
      keys: keys.map((key) => ({ ...key, user: toPublicUser(key.user) })),
    };
  } catch (error) {
    logger.error("Error listing all API keys:", error);
    return { success: false, error: "Failed to list API keys" };
  }
}
export async function revokeApiKeyAdmin(id: string) {
  try {
    const session = await getSession();
    const user = await getUserContext(session?.id);
    if (!user?.isGlobalAdmin) {
      return { success: false, error: "Unauthorized" };
    }
    const apiKey = await db.query.apiKeys.findFirst({
      where: eq(apiKeys.id, id),
      columns: {
        id: true,
        userId: true,
        name: true,
      },
      with: {
        user: {
          columns: {
            id: true,
            handle: true,
            preferredName: true,
          },
        },
      },
    });
    if (!apiKey) {
      return { success: false, error: "Not found" };
    }
    await db.update(apiKeys).set({ isRevoked: true }).where(eq(apiKeys.id, id));
    await auditLog(user.id, "delete", "api_key", id, {
      name: apiKey.name,
      ownerId: apiKey.userId,
      ownerName: getUserDisplayName(apiKey.user),
      adminRevoke: true,
    });
    revalidatePath("/admin/api-keys");
    return { success: true };
  } catch (error) {
    logger.error("Error revoking API key:", error);
    return { success: false, error: "Failed to revoke API key" };
  }
}
