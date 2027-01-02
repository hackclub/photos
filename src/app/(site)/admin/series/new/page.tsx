import { FolderForm } from "@/features/admin/components/folder-form";
import { requireAdmin } from "@/server/auth/guards";

export default async function NewFolderPage() {
  await requireAdmin("/admin/series/new");
  return <FolderForm />;
}
