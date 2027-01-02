import { AdminSubNav } from "@/features/admin/components/admin-sub-nav";
import { createPageOgMetadata } from "@/lib/page-metadata";
export const metadata = createPageOgMetadata("admin");

export const dynamic = "force-dynamic";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <AdminSubNav />
      <div className="pb-16">{children}</div>
    </>
  );
}
