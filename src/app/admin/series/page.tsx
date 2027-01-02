import { IconPlus } from "@tabler/icons-react";
import { count, desc, eq, inArray, type SQL, sql, sum } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/features/users/actions";
import { buttonClass } from "@/components/ui/button-class";
import { PageHeader } from "@/components/ui/kit";
import { db } from "@/server/db";
import { events, media, series, seriesAdmins } from "@/server/db/schema";
import { logger } from "@/server/logger";
import { getUserContext } from "@/server/auth/policy";
import SeriesClient from "@/features/admin/components/series-admin";
export default async function ManageSeriesPage() {
  const userResult = await getCurrentUser();
  if (!userResult.success || !userResult.user) {
    redirect("/auth/signin?callbackUrl=/admin/series");
  }
  const ctx = await getUserContext(userResult.user.id);
  if (!ctx || ctx.isBanned) {
    redirect("/unauthorized");
  }
  const user = userResult.user;
  let whereClause: SQL | undefined;
  if (!ctx.isGlobalAdmin) {
    const seriesAdminSeries = await db
      .select({ id: seriesAdmins.seriesId })
      .from(seriesAdmins)
      .where(eq(seriesAdmins.userId, user.id));
    const seriesIds = seriesAdminSeries.map((s) => s.id);
    if (seriesIds.length === 0) {
      return (
        <>
          <PageHeader
            title="Folders"
            description="Organize albums into folders"
            actions={
              <Link
                prefetch={false}
                href="/admin/series/new"
                className={buttonClass("primary")}
              >
                <IconPlus size={16} stroke={1.75} />
                New folder
              </Link>
            }
          />
          <div className="px-4 sm:px-6">
            <SeriesClient series={[]} />
          </div>
        </>
      );
    }
    whereClause = inArray(series.id, seriesIds);
  }
  const seriesWithStats = await db
    .select({
      series: series,
      eventCount: count(events.id),
    })
    .from(series)
    .leftJoin(events, sql`${series.id} = ${events.seriesId}`)
    .where(whereClause)
    .groupBy(series.id)
    .orderBy(desc(series.createdAt));
  const { getAssetProxyUrl } = await import("@/server/media/storage");
  const { getMediaThumbnailUrl } = await import("@/lib/media-urls");
  const seriesWithThumbnails = await Promise.all(
    seriesWithStats.map(async ({ series: s, eventCount }) => {
      let thumbnailUrl = null;
      let totalPhotos = 0;
      let totalSize = 0;
      if (s.bannerS3Key) {
        thumbnailUrl = getAssetProxyUrl("series-banner", s.id);
      }
      const seriesEvents = await db.query.events.findMany({
        where: (events, { eq }) => eq(events.seriesId, s.id),
      });
      if (seriesEvents.length > 0) {
        const mediaStatsResult = await db
          .select({
            count: count(media.id),
            size: sum(media.fileSize),
          })
          .from(media)
          .where(
            sql`${media.eventId} IN (${sql.join(
              seriesEvents.map((e) => sql`${e.id}`),
              sql`, `,
            )})`,
          )
          .execute();
        totalPhotos = mediaStatsResult[0]?.count || 0;
        totalSize = Number(mediaStatsResult[0]?.size || 0);
        if (!thumbnailUrl) {
          const firstPhoto = await db.query.media.findFirst({
            where: (media, { inArray }) =>
              inArray(
                media.eventId,
                seriesEvents.map((e) => e.id),
              ),
            orderBy: (media, { desc }) => [desc(media.uploadedAt)],
          });
          if (firstPhoto) {
            try {
              thumbnailUrl = getMediaThumbnailUrl(
                firstPhoto.id,
                "sm",
                null,
                "none",
              );
            } catch (error) {
              logger.error("Error fetching thumbnail:", error);
            }
          }
        }
      }
      return {
        ...s,
        eventCount,
        totalPhotos,
        totalSize,
        thumbnailUrl,
      };
    }),
  );
  return (
    <>
      <PageHeader
        title="Folders"
        description="Organize albums into folders"
        actions={
          <Link
            prefetch={false}
            href="/admin/series/new"
            className={buttonClass("primary")}
          >
            <IconPlus size={16} stroke={1.75} />
            New folder
          </Link>
        }
      />
      <div className="px-4 sm:px-6">
        <SeriesClient series={seriesWithThumbnails} />
      </div>
    </>
  );
}
