import { AdminSubNav } from "@/components/admin/AdminSubNav";
import { createPageOgMetadata } from "@/lib/metadata";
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
