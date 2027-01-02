import { and, desc, eq } from "drizzle-orm";
import { auditLog } from "@/server/audit";
import { db } from "@/server/db";
import {
  faceBlurSubscriptions,
  facePrivacyPreferences,
  faceScans,
} from "@/server/db/schema";
import { ensure } from "@/server/errors";
import { userRoute } from "@/server/http";

/** The scan before it takes over. Without one, matching is turned off. */
export const DELETE = userRoute<{ id: string }>(
  "Deleting a face scan",
  async ({ params: { id }, viewer: { id: userId } }) => {
    await db.transaction(async (tx) => {
      const [deleted] = await tx
        .delete(faceScans)
        .where(and(eq(faceScans.id, id), eq(faceScans.userId, userId)))
        .returning({ isActive: faceScans.isActive });
      ensure(deleted, "Face scan not found", 404);
      if (!deleted.isActive) return;
      const updatedAt = new Date();
      const previous = await tx.query.faceScans.findFirst({
        where: and(eq(faceScans.userId, userId), eq(faceScans.status, "ready")),
        orderBy: [desc(faceScans.createdAt)],
        columns: { id: true },
      });
      if (previous) {
        await tx
          .update(faceScans)
          .set({ isActive: true, updatedAt })
          .where(eq(faceScans.id, previous.id));
        return;
      }
      await tx
        .update(facePrivacyPreferences)
        .set({ matchingEnabled: false, revokedAt: updatedAt, updatedAt })
        .where(eq(facePrivacyPreferences.userId, userId));
      await tx
        .update(faceBlurSubscriptions)
        .set({ active: false, updatedAt })
        .where(eq(faceBlurSubscriptions.userId, userId));
    });
    await auditLog(userId, "delete", "face_scan", id);
    return { ok: true };
  },
);
