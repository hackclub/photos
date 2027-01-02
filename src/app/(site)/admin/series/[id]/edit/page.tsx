import { FolderForm } from "@/features/admin/components/folder-form";
import { getAdminsOf } from "@/features/admin/queries";
import { managedSeries } from "@/features/albums/access";
import { bannerUrl } from "@/lib/media-urls";
import { orNotFound, requireOrganizer } from "@/server/auth/guards";

export default async function EditFolderPage({
  params,
}: PageProps<"/admin/series/[id]/edit">) {
  const { id } = await params;
  const viewer = await requireOrganizer(`/admin/series/${id}/edit`);
  const folder = await orNotFound(managedSeries(viewer, id));
  return (
    <FolderForm
      key={id}
      folder={{
        id,
        name: folder.name,
        slug: folder.slug,
        description: folder.description ?? "",
        visibility: folder.visibility,
        banner: folder.bannerS3Key ? bannerUrl("series-banner", id) : null,
        admins: await getAdminsOf(viewer, "series", id),
        canDelete: viewer.isGlobalAdmin,
      }}
    />
  );
}
