import { redirect } from "next/navigation";
import { getSession } from "@/server/auth/session";
import { getUserContext } from "@/server/auth/policy";
import NewSeriesClient from "@/features/admin/components/new-series";
export default async function NewSeriesPage() {
  const session = await getSession();
  if (!session) {
    redirect("/auth/signin?callbackUrl=/admin/series/new");
  }
  const ctx = await getUserContext(session.id);
  if (!ctx || ctx.isBanned || !ctx.isGlobalAdmin) {
    redirect("/unauthorized");
  }
  return <NewSeriesClient />;
}
