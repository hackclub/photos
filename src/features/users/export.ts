import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/server/db";
import { dataExports } from "@/server/db/schema";
import { removeZip, zipStatus } from "@/server/zip/build";

export const exportKey = (id: string) => `exports/${id}/archive.zip`;

/** Also stops it, when it's still packing. */
export async function removeExport({
  id,
}: Pick<typeof dataExports.$inferSelect, "id">) {
  await removeZip(id);
  await db.delete(dataExports).where(eq(dataExports.id, id));
}

export async function getLatestExport(userId: string) {
  const row = await db.query.dataExports.findFirst({
    where: eq(dataExports.userId, userId),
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
    createdAt: row.createdAt.toISOString(),
    completedAt: row.completedAt?.toISOString() ?? null,
  };
}
export type LatestExport = NonNullable<
  Awaited<ReturnType<typeof getLatestExport>>
>;
