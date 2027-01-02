import { AlbumForm } from "@/features/admin/components/album-form";
import { getAdminsOf, getFolderChoices } from "@/features/admin/queries";
import { managedEvent } from "@/features/albums/access";
import { bannerUrl } from "@/lib/media-urls";
import { orNotFound, requireOrganizer } from "@/server/auth/guards";

export default async function EditAlbumPage({
  params,
}: PageProps<"/admin/events/[id]/edit">) {
  const { id } = await params;
  const viewer = await requireOrganizer(`/admin/events/${id}/edit`);
  const event = await orNotFound(managedEvent(viewer, id));
  // Whoever only runs this album doesn't get to pick who else does.
  const mayPickAdmins =
    viewer.isGlobalAdmin || viewer.adminSeriesIds.has(event.seriesId ?? "");
  const [folders, admins] = await Promise.all([
    getFolderChoices(viewer),
    mayPickAdmins ? getAdminsOf(viewer, "event", id) : null,
  ]);
  return (
    <AlbumForm
      key={id}
      folders={folders}
      album={{
        id,
        banner: event.bannerS3Key ? bannerUrl("event-banner", id) : null,
        inviteCode: event.inviteCode,
        admins,
        values: {
          name: event.name,
          slug: event.slug,
          description: event.description ?? "",
          visibility: event.visibility,
          requiresInvite: event.requiresInvite,
          seriesId: event.seriesId ?? "",
          eventDate: event.eventDate?.toISOString().slice(0, 10) ?? "",
          location: event.location ?? "",
          locationCity: event.locationCity ?? "",
          locationCountry: event.locationCountry ?? "",
          latitude: event.latitude,
          longitude: event.longitude,
        },
      }}
    />
  );
}
