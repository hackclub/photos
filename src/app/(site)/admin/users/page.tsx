import { AdminPage } from "@/features/admin/components/admin-page";
import { UsersAdmin } from "@/features/admin/components/users-admin";
import { getUsers } from "@/features/admin/queries";
import { requireAdmin } from "@/server/auth/guards";

export default async function UsersPage() {
  await requireAdmin("/admin/users");
  return (
    <AdminPage title="Users" description="Accounts, roles, bans and merges.">
      <UsersAdmin users={await getUsers()} />
    </AdminPage>
  );
}
