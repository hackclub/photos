import { redirect } from "next/navigation";
import { listApiKeys } from "@/app/actions/api-keys";
import ApiReference from "@/components/developer/ApiReference";
import { PageHeader } from "@/components/ui/kit";
import { getSession } from "@/lib/auth";
import { createPageOgMetadata } from "@/lib/metadata";
import { getUserContext } from "@/lib/policy";
import DeveloperDashboard from "./DeveloperClient";
export const metadata = createPageOgMetadata("developer");
export default async function DeveloperPage() {
  const session = await getSession();
  if (!session) {
    redirect("/auth/signin?callbackUrl=/developer");
  }
  const result = await listApiKeys();
  const user = await getUserContext(session.id);
  return (
    <div className="mx-auto max-w-3xl pb-16">
      <PageHeader title="Developers" description="Build on Hack Club Photos." />
      <div className="space-y-6 px-4 sm:px-6">
        <DeveloperDashboard
          initialKeys={result.keys || []}
          isGlobalAdmin={!!user?.isGlobalAdmin}
          loadError={
            result.success
              ? undefined
              : "Could not load your keys. Refresh to try again."
          }
        />
        <ApiReference />
      </div>
    </div>
  );
}
