import { redirect } from "next/navigation";
import { profileOf } from "@/components/layout/nav";
import { getViewer } from "@/server/auth/viewer";

export default async function MyPhotosPage() {
  const viewer = await getViewer();
  redirect(viewer ? profileOf(viewer) : "/");
}
