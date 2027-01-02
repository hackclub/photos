"use server";
import { desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { auditLog } from "@/server/audit";
import { can, getUserContext } from "@/server/auth/policy";
import { getSession } from "@/server/auth/session";
import { db } from "@/server/db";
import { media, reports } from "@/server/db/schema";
import { logger } from "@/server/logger";
export async function createReport(mediaId: string, reason: string) {
  const session = await getSession();
  const user = await getUserContext(session?.id);
  if (!user) {
    return { success: false, error: "Unauthorized" };
  }
  if (!reason.trim()) {
    return { success: false, error: "Reason is required" };
  }
  if (reason.length > 2000) {
    return { success: false, error: "Reason is too long" };
  }
  try {
    const mediaItem = await db.query.media.findFirst({
      where: eq(media.id, mediaId),
      with: { event: true },
    });
    if (!mediaItem) {
      return { success: false, error: "Media not found" };
    }
    if (!(await can(user, "view", "media", mediaItem))) {
      return { success: false, error: "Forbidden" };
    }
    const [newReport] = await db
      .insert(reports)
      .values({
        mediaId,
        reporterId: user.id,
        reason: reason.trim(),
      })
      .returning();
    await auditLog(user.id, "create", "report", newReport.id, {
      mediaId,
      reason,
    });
    return { success: true };
  } catch (error) {
    logger.error("Error creating report:", error);
    return { success: false, error: "Failed to submit report" };
  }
}
export async function getReports() {
  const session = await getSession();
  const user = await getUserContext(session?.id);
  if (!user) {
    return { success: false, error: "Unauthorized" };
  }
  if (!(await can(user, "manage", "report", null))) {
    return { success: false, error: "Forbidden" };
  }
  try {
    const allReports = await db.query.reports.findMany({
      limit: 500,
      with: {
        media: {
          with: {
            uploadedBy: {
              columns: {
                id: true,
                handle: true,
                preferredName: true,
                slackId: true,
              },
            },
          },
        },
        reporter: {
          columns: {
            id: true,
            handle: true,
            preferredName: true,
            slackId: true,
          },
        },
        resolvedBy: {
          columns: {
            id: true,
            handle: true,
            preferredName: true,
            slackId: true,
          },
        },
      },
      orderBy: [desc(reports.createdAt)],
    });
    return { success: true, reports: allReports };
  } catch (error) {
    logger.error("Error fetching reports:", error);
    return { success: false, error: "Failed to fetch reports" };
  }
}
export async function resolveReport(
  reportId: string,
  status: "resolved" | "ignored",
  notes?: string,
) {
  const session = await getSession();
  const user = await getUserContext(session?.id);
  if (!user) {
    return { success: false, error: "Unauthorized" };
  }
  if (!(await can(user, "manage", "report", null))) {
    return { success: false, error: "Forbidden" };
  }
  try {
    await db
      .update(reports)
      .set({
        status,
        resolvedAt: new Date(),
        resolvedById: user.id,
        resolutionNotes: notes,
      })
      .where(eq(reports.id, reportId));
    await auditLog(user.id, "update", "report", reportId, { status, notes });
    revalidatePath("/admin/reports");
    revalidatePath("/users/[username]", "page");
    return { success: true };
  } catch (error) {
    logger.error("Error resolving report:", error);
    return { success: false, error: "Failed to resolve report" };
  }
}
export async function getUserReports() {
  const session = await getSession();
  const user = await getUserContext(session?.id);
  if (!user) {
    return { success: false, error: "Unauthorized" };
  }
  try {
    const userReports = await db.query.reports.findMany({
      where: eq(reports.reporterId, user.id),
      limit: 200,
      with: {
        media: true,
      },
      orderBy: [desc(reports.createdAt)],
    });
    return { success: true, reports: userReports };
  } catch (error) {
    logger.error("Error fetching user reports:", error);
    return { success: false, error: "Failed to fetch reports" };
  }
}
