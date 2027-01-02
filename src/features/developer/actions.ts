"use server";

import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { id, userAction } from "@/server/action";
import { auditLog } from "@/server/audit";
import { hashApiKey } from "@/server/auth/api-key";
import { db } from "@/server/db";
import { apiKeys } from "@/server/db/schema";
import { ensure } from "@/server/errors";
import { refreshPages } from "@/server/revalidate";

export const createApiKey = userAction(
  "Failed to create API key",
  [
    z.object({
      name: z.string().trim().min(1, "It needs a name").max(100),
      note: z.string().trim().max(500).default(""),
      canUpload: z.boolean().default(false),
      isAdmin: z.boolean().default(false),
    }),
  ],
  async (viewer, { isAdmin, ...input }) => {
    ensure(
      !isAdmin || viewer.isGlobalAdmin,
      "Only global admins can create admin API keys",
    );
    const canUpload = input.canUpload || isAdmin;
    const key = `hcp_${randomBytes(24).toString("hex")}`;
    const [row] = await db
      .insert(apiKeys)
      .values({
        ...input,
        key: hashApiKey(key),
        userId: viewer.id,
        canUpload,
        isAdmin,
      })
      .returning({ id: apiKeys.id });
    await auditLog(viewer.id, "create", "api_key", row.id, {
      name: input.name,
      canUpload,
      isAdmin,
    });
    refreshPages();
    return { key };
  },
);

/** People revoke their own keys, global admins anybody's. */
export const revokeApiKey = userAction(
  "Failed to revoke API key",
  [id],
  async (viewer, keyId) => {
    const [key] = await db
      .update(apiKeys)
      .set({ isRevoked: true })
      .where(
        and(
          eq(apiKeys.id, keyId),
          viewer.isGlobalAdmin ? undefined : eq(apiKeys.userId, viewer.id),
        ),
      )
      .returning({ name: apiKeys.name, ownerId: apiKeys.userId });
    ensure(key, "Not found");
    await auditLog(viewer.id, "delete", "api_key", keyId, key);
    refreshPages();
  },
);
