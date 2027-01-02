import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  AdminPageContent,
  AdminPageHeader,
} from "@/features/admin/components/admin-page";
import Adoption from "@/features/faces/components/adoption";
import FaceAdminClient from "@/features/faces/components/faces-admin";
import { getCurrentUser } from "@/features/users/actions";
import { getUserContext } from "@/server/auth/policy";

export const metadata: Metadata = {
  title: "Face Indexing | Admin | Hack Club Photos",
};

export default async function FaceAdminPage() {
  const current = await getCurrentUser();
  if (!current.success || !current.user) {
    redirect("/auth/signin?callbackUrl=/admin/faces");
  }
  const context = await getUserContext(current.user.id);
  if (!context?.isGlobalAdmin) redirect("/unauthorized");
  return (
    <>
      <AdminPageHeader
        title="Faces"
        description="Control album indexing, automatic scans, suggestions, and the vision queue."
      />
      <AdminPageContent>
        <Adoption />
        <FaceAdminClient />
      </AdminPageContent>
    </>
  );
}
