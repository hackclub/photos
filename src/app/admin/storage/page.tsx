import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/features/users/actions";
import {
  AdminPageContent,
  AdminPageHeader,
} from "@/features/admin/components/admin-page";
import { getUserContext } from "@/server/auth/policy";
import StorageClient from "@/features/admin/components/storage-admin";
export const metadata: Metadata = {
  title: "Storage | Admin | Hack Club Photos",
  description: "View storage usage statistics and breakdown",
};
export default async function StoragePage() {
  const userResult = await getCurrentUser();
  if (!userResult.success || !userResult.user) {
    redirect("/auth/signin?callbackUrl=/admin/storage");
  }
  const user = userResult.user;
  const ctx = await getUserContext(user.id);
  if (!ctx?.isGlobalAdmin) {
    redirect("/unauthorized");
  }
  return (
    <>
      <AdminPageHeader
        title="Storage"
        description="Overview of storage usage across the platform"
      />
      <AdminPageContent>
        <StorageClient />
      </AdminPageContent>
    </>
  );
}
