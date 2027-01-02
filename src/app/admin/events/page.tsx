import { IconPlus } from "@tabler/icons-react";
import { count, desc, eq, inArray, or, type SQL, sql, sum } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { buttonClass } from "@/components/ui/button-class";
import { PageHeader } from "@/components/ui/kit";
import EventsClient from "@/features/admin/components/events-admin";
import { getCurrentUser } from "@/features/users/actions";
import { getUserContext } from "@/server/auth/policy";
import { db } from "@/server/db";
import { eventAdmins, events, media, seriesAdmins } from "@/server/db/schema";
import { logger } from "@/server/logger";
export default async function ManageEventsPage() {
  const userResult = await getCurrentUser();
  if (!userResult.success || !userResult.user) {
    redirect("/auth/signin?callbackUrl=/admin/events");
  }
  const ctx = await getUserContext(userResult.user.id);
  if (!ctx || ctx.isBanned) {
    redirect("/unauthorized");
  }
  const user = userResult.user;
  let whereClause: SQL | undefined;
  if (!ctx.isGlobalAdmin) {
    const directAdminEvents = await db
      .select({ id: eventAdmins.eventId })
      .from(eventAdmins)
      .where(eq(eventAdmins.userId, user.id));
    const directEventIds = directAdminEvents.map((e) => e.id);
    const seriesAdminSeries = await db
      .select({ id: seriesAdmins.seriesId })
      .from(seriesAdmins)
      .where(eq(seriesAdmins.userId, user.id));
    const seriesIds = seriesAdminSeries.map((s) => s.id);
    const conditions = [];
    if (directEventIds.length > 0) {
      conditions.push(inArray(events.id, directEventIds));
    }
    if (seriesIds.length > 0) {
      conditions.push(inArray(events.seriesId, seriesIds));
    }
    if (conditions.length === 0) {
      return (
        <>
          <PageHeader
            title="Albums"
            description="Create and manage albums"
            actions={
              <Link
                prefetch={false}
                href="/admin/events/new"
                className={buttonClass("primary")}
              >
                <IconPlus size={16} stroke={1.75} />
                New album
              </Link>
            }
          />
          <div className="px-4 sm:px-6">
            <EventsClient events={[]} />
          </div>
        </>
      );
    }
    whereClause = or(...conditions);
  }
  const eventsWithStats = await db
    .select({
      event: events,
      mediaCount: count(media.id),
      totalSize: sum(media.fileSize),
    })
    .from(events)
    .leftJoin(media, sql`${events.id} = ${media.eventId}`)
    .where(whereClause)
    .groupBy(events.id)
    .orderBy(desc(events.createdAt));
  const { getAssetProxyUrl } = await import("@/server/media/storage");
  const { getMediaThumbnailUrl } = await import("@/lib/media-urls");
  const eventsWithThumbnails = await Promise.all(
    eventsWithStats.map(async ({ event, mediaCount, totalSize }) => {
      let thumbnailUrl = null;
      if (event.bannerS3Key) {
        thumbnailUrl = getAssetProxyUrl("event-banner", event.id);
      }
      if (!thumbnailUrl) {
        const firstPhoto = await db.query.media.findFirst({
          where: (media, { eq }) => eq(media.eventId, event.id),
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
      return {
        ...event,
        isAdmin: true,
        mediaCount,
        totalSize: Number(totalSize || 0),
        thumbnailUrl,
      };
    }),
  );
  return (
    <>
      <PageHeader
        title="Albums"
        description="Create and manage albums"
        actions={
          <Link
            prefetch={false}
            href="/admin/events/new"
            className={buttonClass("primary")}
          >
            <IconPlus size={16} stroke={1.75} />
            New album
          </Link>
        }
      />
      <div className="px-4 sm:px-6">
        <EventsClient events={eventsWithThumbnails} />
      </div>
    </>
  );
}
