import type { ReactNode } from "react";
import { AdminNav } from "@/features/admin/components/admin-nav";
import { createPageOgMetadata } from "@/lib/page-metadata";
import { requireOrganizer } from "@/server/auth/guards";

export const metadata = createPageOgMetadata("admin");

export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const viewer = await requireOrganizer("/admin");
  return (
    <>
      <AdminNav isGlobalAdmin={viewer.isGlobalAdmin} />
      <div className="pb-16">{children}</div>
    </>
  );
}
