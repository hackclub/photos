"use server";
import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { auditLog } from "@/server/audit";
import { hashApiKey } from "@/server/auth/api-key-hash";
import { can, getUserContext } from "@/server/auth/policy";
import { getSession } from "@/server/auth/session";
import { db } from "@/server/db";
import { apiKeys } from "@/server/db/schema";
import { logger } from "@/server/logger";
export async function createApiKey(
  name: string,
  canUpload: boolean = false,
  note: string = "",
  isAdmin: boolean = false,
) {
  try {
    const session = await getSession();
    const user = await getUserContext(session?.id);
    if (!user) {
      return { success: false, error: "Unauthorized" };
    }
    if (!(await can(user, "create", "api_key", null))) {
      return { success: false, error: "Unauthorized" };
    }
    if (isAdmin && !user.isGlobalAdmin) {
      return {
        success: false,
        error: "Only global admins can create admin API keys",
      };
    }
    const key = `hcp_${randomBytes(24).toString("hex")}`;
    const [newKey] = await db
      .insert(apiKeys)
      .values({
        key: hashApiKey(key),
        userId: user.id,
        name,
        canUpload: canUpload || isAdmin,
        isAdmin,
        note,
      })
      .returning();
    await auditLog(user.id, "create", "api_key", newKey.id, {
      name,
      canUpload: canUpload || isAdmin,
      isAdmin,
    });
    revalidatePath("/developer");
    return { success: true, key };
  } catch (error) {
    logger.error("Error creating API key:", error);
    return { success: false, error: "Failed to create API key" };
  }
}
export async function listApiKeys() {
  try {
    const session = await getSession();
    const user = await getUserContext(session?.id);
    if (!user) {
      return { success: false, error: "Unauthorized" };
    }
    if (!(await can(user, "view", "api_key", null))) {
      return { success: false, error: "Unauthorized" };
    }
    const keys = await db.query.apiKeys.findMany({
      where: and(eq(apiKeys.userId, user.id), eq(apiKeys.isRevoked, false)),
      orderBy: (apiKeys, { desc }) => [desc(apiKeys.createdAt)],
      columns: {
        id: true,
        name: true,
        note: true,
        createdAt: true,
        lastUsedAt: true,
        canUpload: true,
        isAdmin: true,
      },
    });
    return { success: true, keys };
  } catch (error) {
    logger.error("Error listing API keys:", error);
    return { success: false, error: "Failed to list API keys" };
  }
}
export async function revokeApiKey(id: string) {
  try {
    const session = await getSession();
    const user = await getUserContext(session?.id);
    if (!user) {
      return { success: false, error: "Unauthorized" };
    }
    const apiKey = await db.query.apiKeys.findFirst({
      where: eq(apiKeys.id, id),
      columns: {
        id: true,
        userId: true,
        name: true,
      },
    });
    if (!apiKey) {
      return { success: false, error: "Not found" };
    }
    if (!(await can(user, "delete", "api_key", apiKey))) {
      return { success: false, error: "Unauthorized" };
    }
    await db.update(apiKeys).set({ isRevoked: true }).where(eq(apiKeys.id, id));
    await auditLog(user.id, "delete", "api_key", id, { name: apiKey.name });
    revalidatePath("/developer");
    return { success: true };
  } catch (error) {
    logger.error("Error revoking API key:", error);
    return { success: false, error: "Failed to revoke API key" };
  }
}
