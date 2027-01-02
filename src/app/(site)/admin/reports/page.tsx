import { AdminPage } from "@/features/admin/components/admin-page";
import { ReportsAdmin } from "@/features/admin/components/reports-admin";
import { getReports } from "@/features/admin/queries";
import { requireAdmin } from "@/server/auth/guards";

export default async function ReportsPage() {
  await requireAdmin("/admin/reports");
  return (
    <AdminPage
      title="Reports"
      description="Photos someone said something about."
    >
      <ReportsAdmin reports={await getReports()} />
    </AdminPage>
  );
}
