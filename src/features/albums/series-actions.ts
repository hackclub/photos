"use server";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { auditLog } from "@/server/audit";
import {
  can,
  getUserContext,
  invalidateUserContext,
} from "@/server/auth/policy";
import { getSession } from "@/server/auth/session";
import { db } from "@/server/db";
import { series } from "@/server/db/schema";
import { logger } from "@/server/logger";
import { deleteMediaAndThumbnail } from "@/server/media/thumbnail";

function isUUID(str: string): boolean {
  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return uuidRegex.test(str);
}
export async function deleteSeries(seriesIdOrSlug: string) {
  const session = await getSession();
  const user = await getUserContext(session?.id);
  if (!user) {
    return { success: false, error: "Unauthorized" };
  }
  const seriesData = await db.query.series.findFirst({
    where: isUUID(seriesIdOrSlug)
      ? eq(series.id, seriesIdOrSlug)
      : eq(series.slug, seriesIdOrSlug),
  });
  if (!seriesData) {
    return { success: false, error: "Folder not found" };
  }
  if (!(await can(user, "delete", "series", seriesData))) {
    return { success: false, error: "Forbidden" };
  }
  if (seriesData.bannerS3Key) {
    try {
      await deleteMediaAndThumbnail(seriesData.bannerS3Key, null);
    } catch (error) {
      logger.error("Error deleting banner from S3:", error);
      return {
        success: false,
        error: "Failed to delete folder banner from S3",
      };
    }
  }
  await db.delete(series).where(eq(series.id, seriesData.id));
  await auditLog(user.id, "delete", "series", seriesData.id);
  revalidatePath("/series");
  revalidatePath("/admin/series");
  return { success: true };
}
interface SeriesInput {
  name: string;
  slug: string;
  description?: string;
  visibility?: "public" | "auth_required" | "unlisted";
}
export async function updateSeries(seriesId: string, data: SeriesInput) {
  const session = await getSession();
  const user = await getUserContext(session?.id);
  if (!user) {
    return { success: false, error: "Unauthorized" };
  }
  const seriesData = await db.query.series.findFirst({
    where: eq(series.id, seriesId),
  });
  if (!seriesData) {
    return { success: false, error: "Folder not found" };
  }
  if (!(await can(user, "update", "series", seriesData))) {
    return { success: false, error: "Forbidden" };
  }
  const { name, description, visibility, slug } = data;
  try {
    const [updatedSeries] = await db
      .update(series)
      .set({
        name,
        slug,
        description,
        visibility,
        updatedAt: new Date(),
      })
      .where(eq(series.id, seriesData.id))
      .returning();
    await auditLog(user.id, "update", "series", seriesData.id, {
      changes: Object.keys(data),
    });
    revalidatePath(`/series/${updatedSeries.slug}`);
    revalidatePath("/series");
    revalidatePath("/admin/series");
    return { success: true, series: updatedSeries };
  } catch (error: unknown) {
    logger.error("Update series error:", error);
    const errorMessage =
      error instanceof Error ? error.message : "Failed to update folder";
    return {
      success: false,
      error: errorMessage,
    };
  }
}
export async function getSeries(seriesId: string) {
  const session = await getSession();
  const user = await getUserContext(session?.id);
  const seriesData = await db.query.series.findFirst({
    where: eq(series.id, seriesId),
  });
  if (!seriesData) {
    return { success: false, error: "Folder not found" };
  }
  if (!(await can(user, "view", "series", seriesData))) {
    return { success: false, error: "Unauthorized" };
  }
  return { success: true, series: seriesData };
}
export async function getAllSeries() {
  try {
    const session = await getSession();
    const user = await getUserContext(session?.id);
    const allSeries = await db.query.series.findMany({
      orderBy: (series, { desc }) => [desc(series.createdAt)],
    });
    const accessibleSeries = [];
    for (const s of allSeries) {
      if (await can(user, "view", "series", s)) {
        accessibleSeries.push(s);
      }
    }
    return { success: true, series: accessibleSeries };
  } catch (error) {
    logger.error("Error fetching all series:", error);
    return { success: false, error: "Failed to fetch folders" };
  }
}
export async function createSeries(data: SeriesInput) {
  const session = await getSession();
  const user = await getUserContext(session?.id);
  if (!user) {
    return { success: false, error: "Unauthorized" };
  }
  if (!(await can(user, "create", "series"))) {
    return { success: false, error: "Forbidden" };
  }
  if (!user.isGlobalAdmin) {
    return { success: false, error: "Forbidden" };
  }
  const { name, description, visibility, slug } = data;
  if (!name.trim()) {
    return { success: false, error: "Folder name is required" };
  }
  if (!slug.trim()) {
    return { success: false, error: "Folder slug is required" };
  }
  try {
    const [newSeries] = await db
      .insert(series)
      .values({
        name,
        slug,
        description,
        visibility,
        createdById: user.id,
      })
      .returning();
    const { seriesAdmins } = await import("@/server/db/schema");
    await db.insert(seriesAdmins).values({
      seriesId: newSeries.id,
      userId: user.id,
    });
    invalidateUserContext(user.id);
    await auditLog(user.id, "create", "series", newSeries.id, {
      name,
      slug,
    });
    revalidatePath("/series");
    revalidatePath("/admin/series");
    return { success: true, series: newSeries };
  } catch (error: unknown) {
    logger.error("Create series error:", error);
    if (error instanceof Error) {
      if (error.message.includes("duplicate key")) {
        return {
          success: false,
          error: "A folder with this slug already exists.",
        };
      }
    }
    const errorMessage =
      error instanceof Error ? error.message : "Failed to create folder";
    return {
      success: false,
      error: errorMessage,
    };
  }
}

export async function checkSeriesSlugAvailability(slug: string) {
  const session = await getSession();
  const user = await getUserContext(session?.id);
  if (!user?.isGlobalAdmin) {
    return { available: true };
  }
  const existing = await db.query.series.findFirst({
    where: eq(series.slug, slug),
  });
  return { available: !existing };
}
