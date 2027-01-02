import { count, desc, eq, sql } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/features/users/actions";
import { Photo } from "@/features/gallery/components/photo";
import { buttonClass } from "@/components/ui/button-class";
import { PageHeader } from "@/components/ui/kit";
import { db } from "@/server/db";
import { events, media, reports, series, users } from "@/server/db/schema";
import { formatBytes } from "@/lib/format";
import { getMediaThumbnailUrl } from "@/lib/media-urls";
import { getUserContext } from "@/server/auth/policy";

function Stat({
  label,
  value,
  href,
  alert,
}: {
  label: string;
  value: string;
  href?: string;
  alert?: boolean;
}) {
  const inner = (
    <>
      <dt className="text-sm font-semibold text-ink-2">{label}</dt>
      <dd
        className={`lettering text-xl leading-tight ${alert ? "text-danger" : "text-ink"}`}
      >
        {value}
      </dd>
    </>
  );
  return href ? (
    <Link prefetch={false} href={href} className="block hover:opacity-80">
      {inner}
    </Link>
  ) : (
    <div>{inner}</div>
  );
}

export default async function AdminDashboard() {
  const userResult = await getCurrentUser();
  if (!userResult.success || !userResult.user) {
    redirect("/auth/signin?callbackUrl=/admin");
  }
  const ctx = await getUserContext(userResult.user.id);
  if (!ctx || ctx.isBanned) {
    redirect("/unauthorized");
  }
  if (!ctx.isGlobalAdmin) {
    redirect("/admin/events");
  }
  const [
    storageStats,
    usersCount,
    eventsCount,
    seriesCount,
    pendingReportsCount,
    recentMedia,
  ] = await Promise.all([
    // One indexed aggregate instead of listing the whole bucket on every load.
    // The Storage page still does the full scan, off the critical path.
    db
      .select({
        totalFiles: count(),
        totalSize: sql<number>`coalesce(sum(${media.fileSize}), 0)::float`,
      })
      .from(media)
      .then((res) => res[0]),
    db
      .select({ count: count() })
      .from(users)
      .then((res) => res[0].count),
    db
      .select({ count: count() })
      .from(events)
      .then((res) => res[0].count),
    db
      .select({ count: count() })
      .from(series)
      .then((res) => res[0].count),
    db
      .select({ count: count() })
      .from(reports)
      .where(eq(reports.status, "pending"))
      .then((res) => res[0].count),
    db.query.media.findMany({
      orderBy: [desc(media.uploadedAt)],
      limit: 12,
      with: {
        uploadedBy: {
          columns: {
            id: true,
            name: true,
            handle: true,
            preferredName: true,
            slackId: true,
          },
        },
        event: true,
      },
    }),
  ]);
  return (
    <>
      <PageHeader
        title="Overview"
        actions={
          <>
            <Link
              prefetch={false}
              href="/admin/series/new"
              className={buttonClass("secondary")}
            >
              New folder
            </Link>
            <Link
              prefetch={false}
              href="/admin/events/new"
              className={buttonClass("primary")}
            >
              New album
            </Link>
          </>
        }
      />
      <div className="px-4 sm:px-6">
        <dl className="flex flex-wrap gap-x-10 gap-y-3 rounded-panel bg-surface px-5 py-3">
          <Stat label="Users" value={usersCount.toLocaleString()} />
          <Stat label="Albums" value={eventsCount.toLocaleString()} />
          <Stat label="Folders" value={seriesCount.toLocaleString()} />
          <Stat
            label="Files"
            value={Number(storageStats?.totalFiles || 0).toLocaleString()}
          />
          <Stat
            label="Storage"
            value={formatBytes(Number(storageStats?.totalSize || 0))}
          />
          <Stat
            label="Pending reports"
            value={pendingReportsCount.toLocaleString()}
            href="/admin/reports"
            alert={pendingReportsCount > 0}
          />
        </dl>

        <div className="mb-2 mt-6 flex items-center justify-between">
          <h2 className="lettering text-2xl leading-tight text-ink">
            Recent uploads
          </h2>
          <Link
            prefetch={false}
            href="/"
            className="text-[15px] font-bold text-ink-2 hover:text-ink"
          >
            View all
          </Link>
        </div>
        {recentMedia.length > 0 ? (
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
            {recentMedia.map((item) => (
              <Link
                prefetch={false}
                key={item.id}
                href={`/events/${item.event.slug}`}
                title={`${item.event.name} · ${item.uploadedBy.name}`}
                className="relative photo-tile block aspect-square overflow-hidden rounded-lg bg-surface"
              >
                <Photo
                  src={getMediaThumbnailUrl(item.id, "sm", null, "none")}
                  alt={item.filename}
                  className="size-full"
                />
              </Link>
            ))}
          </div>
        ) : (
          <p className="rounded-panel bg-surface py-12 text-center text-sm text-ink-3">
            No uploads yet
          </p>
        )}
      </div>
    </>
  );
}
