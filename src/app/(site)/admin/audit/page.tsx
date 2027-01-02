import { AdminPage } from "@/features/admin/components/admin-page";
import { AuditLog } from "@/features/admin/components/audit-log";
import { requireAdmin } from "@/server/auth/guards";

export default async function AuditPage() {
  await requireAdmin("/admin/audit");
  return (
    <AdminPage title="Audit log" description="Who did what, and when.">
      <AuditLog />
    </AdminPage>
  );
}
