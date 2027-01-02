import { AdminPage } from "@/features/admin/components/admin-page";
import { StorageAdmin } from "@/features/admin/components/storage-admin";
import { requireAdmin } from "@/server/auth/guards";

export default async function StoragePage() {
  await requireAdmin("/admin/storage");
  return (
    <AdminPage title="Storage" description="What takes up how much room.">
      <StorageAdmin />
    </AdminPage>
  );
}
