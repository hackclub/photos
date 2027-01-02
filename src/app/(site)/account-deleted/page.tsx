import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ButtonLink } from "@/components/ui/button";
import { StatusCard } from "@/components/ui/status-card";

export default async function AccountDeletedPage() {
  if (!(await cookies()).has("account_deleted")) redirect("/");
  return (
    <StatusCard
      title="Bye!"
      description="Your account and everything in it is gone. Come back whenever you like."
      actions={
        <ButtonLink size="lg" href="/">
          Back to photos
        </ButtonLink>
      }
    />
  );
}
