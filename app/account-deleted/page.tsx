import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { StatusCard } from "@/components/ui/StatusCard";
import { buttonClass } from "@/components/ui/button-class";

export default async function AccountDeletedPage() {
  const cookieStore = await cookies();
  const hasDeletedCookie = cookieStore.get("account_deleted");
  if (!hasDeletedCookie) {
    redirect("/");
  }
  return (
    <StatusCard
      title="Account deleted"
      description="Your account and all associated data have been permanently deleted."
      actions={
        <Link
          prefetch={false}
          href="/"
          className={buttonClass("secondary", "md", "w-full")}
        >
          Return home
        </Link>
      }
    />
  );
}
