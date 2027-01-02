import { redirect } from "next/navigation";
import { AlbumForm } from "@/features/admin/components/album-form";
import { getFolderChoices } from "@/features/admin/queries";
import { requireOrganizer } from "@/server/auth/guards";
import { canCreateEvents } from "@/server/auth/permissions";

export default async function NewAlbumPage() {
  const viewer = await requireOrganizer("/admin/events/new");
  if (!canCreateEvents(viewer)) redirect("/unauthorized");
  return <AlbumForm folders={await getFolderChoices(viewer)} />;
}
