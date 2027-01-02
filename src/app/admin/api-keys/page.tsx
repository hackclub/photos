import { redirect } from "next/navigation";
import { listAllApiKeys } from "@/features/admin/api-key-actions";
import {
  AdminPageContent,
  AdminPageHeader,
} from "@/features/admin/components/admin-page";
import ApiKeysClient from "@/features/admin/components/api-keys-admin";
import { getCurrentUser } from "@/features/users/actions";
import { getUserContext } from "@/server/auth/policy";
export default async function AdminApiKeysPage() {
  const userResult = await getCurrentUser();
  if (!userResult.success || !userResult.user) {
    redirect("/auth/signin?callbackUrl=/admin/api-keys");
  }
  const ctx = await getUserContext(userResult.user.id);
  if (!ctx?.isGlobalAdmin) {
    redirect("/unauthorized");
  }
  const keysResult = await listAllApiKeys();
  if (!keysResult.success || !keysResult.keys) {
    return (
      <div className="p-8 text-center text-danger">
        Failed to load API keys.
      </div>
    );
  }
  return (
    <div>
      <AdminPageHeader
        title="API keys"
        description="Manage all API keys across the platform"
      />

      <AdminPageContent>
        <ApiKeysClient initialKeys={keysResult.keys as never} />
      </AdminPageContent>
    </div>
  );
}
