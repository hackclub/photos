import { ButtonLink } from "@/components/ui/button";
import { AdminPage } from "@/features/admin/components/admin-page";
import { ManagedList } from "@/features/admin/components/managed-list";
import { getManagedFolders } from "@/features/admin/queries";
import { requireOrganizer } from "@/server/auth/guards";

export default async function ManagedFoldersPage() {
  const viewer = await requireOrganizer("/admin/series");
  const folders = await getManagedFolders(viewer);
  return (
    <AdminPage
      title="Folders"
      description="Albums that belong together."
      actions={
        viewer.isGlobalAdmin ? (
          <ButtonLink variant="primary" href="/admin/series/new">
            New folder
          </ButtonLink>
        ) : undefined
      }
    >
      <ManagedList
        kind="series"
        rows={folders.map(({ albumCount, ...folder }) => ({
          ...folder,
          meta: `${albumCount} ${albumCount === 1 ? "album" : "albums"}`,
        }))}
      />
    </AdminPage>
  );
}
