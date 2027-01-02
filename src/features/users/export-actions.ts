"use server";
import { and, desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { auditLog } from "@/server/audit";
import { getUserContext } from "@/server/auth/policy";
import { getSession } from "@/server/auth/session";
import { db } from "@/server/db";
import { dataExports } from "@/server/db/schema";
import { logger } from "@/server/logger";
import { deleteFromS3, uploadToS3 } from "@/server/media/storage";
import { rateLimit } from "@/server/rate-limit";
import { filesFor } from "@/server/zip/album";
import { removeZip, startZip, workOnZip, zipStatus } from "@/server/zip/build";
import { exportUserData } from "@/server/zip/user-data";

const WEEK = 7 * 24 * 60 * 60 * 1000;
const PAGE = "/settings";

async function removeExport(row: typeof dataExports.$inferSelect) {
  await removeZip(row.id);
  if (row.s3Key) await deleteFromS3(row.s3Key);
  await db.delete(dataExports).where(eq(dataExports.id, row.id));
}

export async function requestDataExport() {
  let made: typeof dataExports.$inferSelect | undefined;
  try {
    const user = await getUserContext((await getSession())?.id);
    if (!user || user.isBanned) {
      return { success: false, error: "Unauthorized" };
    }
    const old = await db.query.dataExports.findMany({
      where: eq(dataExports.userId, user.id),
    });
    for (const row of old) {
      if (
        row.status === "completed" &&
        Date.now() - row.createdAt.getTime() < WEEK
      ) {
        return { success: false, error: "You can do this once a week." };
      }
      if (
        row.status === "processing" &&
        (await zipStatus(row.id))?.state === "building"
      ) {
        return { success: false, error: "It's already packing." };
      }
    }
    // Deleting one doesn't give the go back, or this packs zips forever.
    const limited = await rateLimit(`data_export:${user.id}`, {
      limit: 3,
      window: 7 * 24 * 60 * 60,
      failOpen: false,
    });
    if (!limited.success) {
      return { success: false, error: "Too many exports. Try next week." };
    }
    for (const row of old) await removeExport(row);

    const id = crypto.randomUUID();
    [made] = await db
      .insert(dataExports)
      .values({
        id,
        userId: user.id,
        status: "processing",
        s3Key: `exports/${id}/archive.zip`,
      })
      .returning();
    const profile = Buffer.from(await exportUserData(user.id));
    const key = `exports/${id}/user-data.json`;
    await uploadToS3(profile, key, "application/json");
    const { files, bytes } = await filesFor({ uploadedBy: user.id }, "media/");
    await startZip({
      id,
      scope: `export:${id}`,
      userId: user.id,
      files: [
        {
          id: "user-data",
          key,
          path: "user-data.json",
          date: Date.now(),
          ours: true,
        },
        ...files,
      ],
    });
    await auditLog(user.id, "create", "data_export", id, {
      files: files.length,
      bytes,
    });
    after(() => workOnZip(id));
    revalidatePath(PAGE);
    return { success: true };
  } catch (error) {
    logger.error("Error requesting data export:", error);
    if (made) await removeExport(made).catch(() => {});
    return { success: false, error: "That didn't work. Try again?" };
  }
}

export async function getLatestExport() {
  const user = await getUserContext((await getSession())?.id);
  if (!user) return null;
  const row = await db.query.dataExports.findFirst({
    where: eq(dataExports.userId, user.id),
    orderBy: [desc(dataExports.createdAt)],
  });
  if (!row) return null;
  const status = await zipStatus(row.id);
  // Finished, but thrown away since. Or it broke off and nobody noticed.
  const state: "building" | "ready" | "failed" | "gone" =
    status?.state ?? (row.status === "completed" ? "gone" : "failed");
  return {
    id: row.id,
    state,
    progress: status?.progress ?? 0,
    createdAt: row.createdAt,
    completedAt: row.completedAt,
  };
}

/** Throws it away. While it's still packing, that also stops it. */
export async function deleteExport(exportId: string) {
  try {
    const user = await getUserContext((await getSession())?.id);
    if (!user) return { success: false, error: "Unauthorized" };
    const row = await db.query.dataExports.findFirst({
      where: and(eq(dataExports.id, exportId), eq(dataExports.userId, user.id)),
    });
    if (!row) return { success: false, error: "Export not found" };
    await removeExport(row);
    await auditLog(user.id, "delete", "data_export", exportId, {
      status: row.status,
    });
    revalidatePath(PAGE);
    return { success: true };
  } catch (error) {
    logger.error("Error deleting export:", error);
    return { success: false, error: "Couldn't throw it away. Try again?" };
  }
}
