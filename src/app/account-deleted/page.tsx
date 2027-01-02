import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { buttonClass } from "@/components/ui/button-class";
import { StatusCard } from "@/components/ui/status-card";

export default async function AccountDeletedPage() {
  const cookieStore = await cookies();
  const hasDeletedCookie = cookieStore.get("account_deleted");
  if (!hasDeletedCookie) {
    redirect("/");
  }
  return (
    <StatusCard
      title="Bye!"
      description="Your account and everything in it is gone. Come back whenever you like."
      actions={
        <Link
          prefetch={false}
          href="/"
          className={buttonClass("secondary", "lg")}
        >
          Back to photos
        </Link>
      }
    />
  );
}
