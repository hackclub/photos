"use server";

import { and, eq } from "drizzle-orm";
import { id, userAction } from "@/server/action";
import { auditLog } from "@/server/audit";
import { inBackground } from "@/server/background";
import { db } from "@/server/db";
import { dataExports } from "@/server/db/schema";
import { ensure } from "@/server/errors";
import { putObject } from "@/server/media/storage";
import { enforceRateLimit } from "@/server/rate-limit";
import { refreshPages } from "@/server/revalidate";
import { filesFor } from "@/server/zip/album";
import { startZip, workOnZip, zipStatus } from "@/server/zip/build";
import { exportUserData } from "@/server/zip/user-data";
import { exportKey, removeExport } from "./export";

const WEEK = 7 * 24 * 60 * 60;

export const requestDataExport = userAction(
  "That didn't work. Try again?",
  [],
  async (viewer) => {
    const userId = viewer.id;
    const old = await db.query.dataExports.findMany({
      where: eq(dataExports.userId, userId),
    });
    for (const row of old) {
      const age = (Date.now() - row.createdAt.getTime()) / 1000;
      ensure(
        row.status !== "completed" || age > WEEK,
        "You can do this once a week.",
      );
      ensure(
        row.status !== "processing" ||
          (await zipStatus(row.id))?.state !== "building",
        "It's already packing.",
      );
    }
    // Deleting one doesn't give the go back, or this packs zips forever.
    await enforceRateLimit(`data_export:${userId}`, {
      limit: 3,
      window: WEEK,
      message: "Too many exports. Try next week.",
    });
    for (const row of old) await removeExport(row);

    const exportId = crypto.randomUUID();
    await db.insert(dataExports).values({
      id: exportId,
      userId,
      status: "processing",
      s3Key: exportKey(exportId),
    });
    try {
      const key = `exports/${exportId}/user-data.json`;
      const profile = Buffer.from(await exportUserData(userId));
      await putObject(key, profile, "application/json");
      const { files, bytes } = await filesFor({ uploadedBy: userId }, "media/");
      await startZip({
        id: exportId,
        scope: `export:${exportId}`,
        userId,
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
      await auditLog(userId, "create", "data_export", exportId, {
        files: files.length,
        bytes,
      });
    } catch (error) {
      await removeExport({ id: exportId }).catch(() => undefined);
      throw error;
    }
    inBackground("Packing an export", () => workOnZip(exportId));
    refreshPages();
  },
);

/** Throws it away. While it's still packing, that also stops it. */
export const deleteExport = userAction(
  "Couldn't throw it away. Try again?",
  [id],
  async (viewer, exportId) => {
    const row = await db.query.dataExports.findFirst({
      where: and(
        eq(dataExports.id, exportId),
        eq(dataExports.userId, viewer.id),
      ),
    });
    ensure(row, "Export not found");
    await removeExport(row);
    await auditLog(viewer.id, "delete", "data_export", exportId, {
      status: row.status,
    });
    refreshPages();
  },
);
