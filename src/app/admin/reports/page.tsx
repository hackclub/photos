import { redirect } from "next/navigation";
import {
  AdminPageContent,
  AdminPageHeader,
} from "@/features/admin/components/admin-page";
import ReportsClient from "@/features/users/components/reports-admin";
import { getUserContext } from "@/server/auth/policy";
import { getSession } from "@/server/auth/session";
export default async function AdminReportsPage() {
  const session = await getSession();
  if (!session) {
    redirect("/auth/signin");
  }
  const ctx = await getUserContext(session.id);
  if (!ctx || ctx.isBanned || !ctx.isGlobalAdmin) {
    redirect("/");
  }
  return (
    <>
      <AdminPageHeader
        title="Reports"
        description="Review and manage reported content and users."
      />
      <AdminPageContent>
        <ReportsClient />
      </AdminPageContent>
    </>
  );
}
