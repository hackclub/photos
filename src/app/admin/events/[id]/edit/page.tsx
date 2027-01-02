import { notFound, redirect } from "next/navigation";
import { getEventAdmins } from "@/features/admin/admin-role-actions";
import { getEvent } from "@/features/albums/event-actions";
import { getAllSeries } from "@/features/albums/series-actions";
import { getCurrentUser } from "@/features/users/actions";
import type { eventAdmins } from "@/server/db/schema";
import { can, getUserContext } from "@/server/auth/policy";
import type { PublicUser } from "@/lib/user-display";
import EditEventClient from "@/features/admin/components/edit-event";
export default async function EditEventPage({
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
  const canEdit = await can(ctx, "manage", "event", id);
  if (!canEdit) {
    redirect("/unauthorized");
  }
  const eventResult = await getEvent(id);
  if (!eventResult.success || !eventResult.event) {
    notFound();
  }
  const event = eventResult.event;
  const seriesResult = await getAllSeries();
  let series = seriesResult.success ? seriesResult.series || [] : [];
  if (!ctx.isGlobalAdmin) {
    const seriesIds = ctx.seriesAdmins.map((sa) => sa.seriesId);
    series = series.filter((s) => seriesIds.includes(s.id));
  }
  const isGlobal = ctx.isGlobalAdmin;
  const isSeries = event.seriesId
    ? await can(ctx, "manage", "series", event.seriesId)
    : false;
  let initialAdmins: (typeof eventAdmins.$inferSelect & {
    user: PublicUser;
  })[] = [];
  let initialPendingAdmins: { id: string; slackId: string; grantedAt: Date }[] =
    [];
  const adminsResult = await getEventAdmins(id);
  if (adminsResult.success && adminsResult.admins) {
    initialAdmins = adminsResult.admins;
    initialPendingAdmins = adminsResult.pendingAdmins || [];
  }
  return (
    <EditEventClient
      event={
        event as unknown as React.ComponentProps<
          typeof EditEventClient
        >["event"]
      }
      series={series}
      initialAdmins={initialAdmins}
      initialPendingAdmins={initialPendingAdmins}
      isGlobalAdmin={isGlobal}
      isSeriesAdmin={isSeries}
    />
  );
}
