import { redirect } from "next/navigation";
import {
  AdminPageContent,
  AdminPageHeader,
} from "@/features/admin/components/admin-page";
import { getSession } from "@/server/auth/session";
import { getUserContext } from "@/server/auth/policy";
import BlurRequestsClient from "@/features/blur/components/blur-requests-admin";

export default async function AdminBlurRequestsPage() {
  const session = await getSession();
  if (!session) redirect("/auth/signin");
  const ctx = await getUserContext(session.id);
  if (!ctx || ctx.isBanned || !ctx.isGlobalAdmin) redirect("/");
  return (
    <>
      <AdminPageHeader
        title="Blur requests"
        description="Review privacy blur submissions."
      />
      <AdminPageContent>
        <BlurRequestsClient />
      </AdminPageContent>
    </>
  );
}
