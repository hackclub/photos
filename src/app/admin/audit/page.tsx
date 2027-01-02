import { count, desc } from "drizzle-orm";
import { redirect } from "next/navigation";
import {
  AdminPageContent,
  AdminPageHeader,
} from "@/features/admin/components/admin-page";
import { AuditClient } from "@/features/admin/components/audit-log";
import { getUserContext } from "@/server/auth/api-key";
import { db } from "@/server/db";
import { auditLogs } from "@/server/db/schema";
export default async function AuditLogsPage() {
  const { user } = await getUserContext();
  if (!user?.isGlobalAdmin) {
    redirect("/");
  }
  const [totalResult] = await db.select({ count: count() }).from(auditLogs);
  const totalCount = totalResult.count;
  const logs = await db.query.auditLogs.findMany({
    orderBy: [desc(auditLogs.createdAt)],
    limit: 50,
    with: {
      user: {
        columns: {
          id: true,
          name: true,
          email: true,
          handle: true,
          preferredName: true,
          slackId: true,
        },
      },
    },
  });
  return (
    <div>
      <AdminPageHeader
        title="Audit log"
        description="A record of admin and system activity."
      />
      <AdminPageContent>
        <AuditClient initialLogs={logs} totalCount={totalCount} />
      </AdminPageContent>
    </div>
  );
}
