import { AdminPage } from "@/features/admin/components/admin-page";
import { Adoption } from "@/features/faces/components/adoption";
import { FacesAdmin } from "@/features/faces/components/faces-admin";
import { requireAdmin } from "@/server/auth/guards";

export default async function FacesPage() {
  await requireAdmin("/admin/faces");
  return (
    <AdminPage title="Faces" description="Finding people in photos.">
      <Adoption />
      <FacesAdmin />
    </AdminPage>
  );
}
