import { BulkCreate } from "@/features/admin/components/bulk-create";
import { managedSeries } from "@/features/albums/access";
import { orNotFound, requireOrganizer } from "@/server/auth/guards";

export default async function BulkCreatePage({
  params,
}: PageProps<"/admin/series/[id]/bulk-create">) {
  const { id } = await params;
  const viewer = await requireOrganizer(`/admin/series/${id}/bulk-create`);
  const { name, slug } = await orNotFound(managedSeries(viewer, id));
  return <BulkCreate folder={{ id, name, slug }} />;
}
