import { AdminPage } from "@/features/admin/components/admin-page";
import { ApiKeysAdmin } from "@/features/admin/components/api-keys-admin";
import { getApiKeys } from "@/features/admin/queries";
import { requireAdmin } from "@/server/auth/guards";

export default async function ApiKeysPage() {
  await requireAdmin("/admin/api-keys");
  return (
    <AdminPage title="API keys" description="Everyone's.">
      <ApiKeysAdmin keys={await getApiKeys()} />
    </AdminPage>
  );
}
