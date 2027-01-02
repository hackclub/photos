import { notFound, redirect } from "next/navigation";
import { getSeriesAdmins } from "@/features/admin/admin-role-actions";
import { getSeries } from "@/features/albums/series-actions";
import { getCurrentUser } from "@/features/users/actions";
import type { seriesAdmins } from "@/server/db/schema";
import { can, getUserContext } from "@/server/auth/policy";
import type { PublicUser } from "@/lib/user-display";
import EditSeriesClient from "@/features/admin/components/edit-series";
export default async function EditSeriesPage({
  params,
}: {
  params: Promise<{
    id: string;
  }>;
}) {
  const { id } = await params;
  const userResult = await getCurrentUser();
  if (!userResult.success || !userResult.user) {
    redirect("/auth/signin");
  }
  const ctx = await getUserContext(userResult.user.id);
  if (!ctx || ctx.isBanned) {
    redirect("/unauthorized");
  }
  const canEdit = await can(ctx, "manage", "series", id);
  if (!canEdit) {
    redirect("/unauthorized");
  }
  const seriesResult = await getSeries(id);
  if (!seriesResult.success || !seriesResult.series) {
    notFound();
  }
  const series = seriesResult.series;
  const isGlobal = ctx.isGlobalAdmin;
  let initialAdmins: (typeof seriesAdmins.$inferSelect & {
    user: PublicUser;
  })[] = [];
  let initialPendingAdmins: { id: string; slackId: string; grantedAt: Date }[] =
    [];
  const adminsResult = await getSeriesAdmins(id);
  if (adminsResult.success && adminsResult.admins) {
    initialAdmins = adminsResult.admins;
    initialPendingAdmins = adminsResult.pendingAdmins || [];
  }
  return (
    <EditSeriesClient
      series={series}
      initialAdmins={initialAdmins}
      initialPendingAdmins={initialPendingAdmins}
      isGlobalAdmin={isGlobal}
    />
  );
}
