import Link from "next/link";
import { redirect } from "next/navigation";
import { ButtonLink } from "@/components/ui/button";
import { Section } from "@/components/ui/page";
import { AdminPage } from "@/features/admin/components/admin-page";
import { getOverview } from "@/features/admin/queries";
import { Photo } from "@/features/gallery/components/photo";
import { cn } from "@/lib/cn";
import { formatBytes } from "@/lib/format";
import { requireOrganizer } from "@/server/auth/guards";

export default async function AdminOverview() {
  const viewer = await requireOrganizer("/admin");
  if (!viewer.isGlobalAdmin) redirect("/admin/events");
  const overview = await getOverview(viewer);
  const { files, reportCount, recent } = overview;
  const facts = {
    Users: overview.userCount,
    Albums: overview.albumCount,
    Folders: overview.folderCount,
    Files: files.count,
    Storage: formatBytes(files.size),
  };
  const term = "text-sm font-semibold text-ink-2";
  const value = "lettering text-xl leading-tight text-ink";
  return (
    <AdminPage
      title="Overview"
      actions={
        <>
          <ButtonLink href="/admin/series/new">New folder</ButtonLink>
          <ButtonLink variant="primary" href="/admin/events/new">
            New album
          </ButtonLink>
        </>
      }
    >
      <dl className="mb-6 flex flex-wrap gap-x-10 gap-y-3 rounded-panel bg-surface px-5 py-3">
        {Object.entries(facts).map(([label, count]) => (
          <div key={label}>
            <dt className={term}>{label}</dt>
            <dd className={value}>{count.toLocaleString("en-US")}</dd>
          </div>
        ))}
        <Link
          prefetch={false}
          href="/admin/reports"
          className="hover:opacity-80"
        >
          <dt className={term}>Pending reports</dt>
          <dd className={cn(value, reportCount > 0 && "text-danger")}>
            {reportCount.toLocaleString("en-US")}
          </dd>
        </Link>
      </dl>
      <Section
        title="Recent uploads"
        actions={
          <Link
            prefetch={false}
            href="/"
            className="text-[15px] font-bold text-ink-2 hover:text-ink"
          >
            View all
          </Link>
        }
      >
        {recent.length > 0 ? (
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
            {recent.map((item) => (
              <Link
                prefetch={false}
                key={item.id}
                href={`/events/${item.event.slug}`}
                title={`${item.event.name} · ${item.uploadedBy.name}`}
                className="aspect-square overflow-hidden rounded-lg"
              >
                <Photo
                  src={item.thumbnailUrl}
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
      </Section>
    </AdminPage>
  );
}
