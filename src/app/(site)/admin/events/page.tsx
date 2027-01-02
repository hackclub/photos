import { ButtonLink } from "@/components/ui/button";
import { AdminPage } from "@/features/admin/components/admin-page";
import { ManagedList } from "@/features/admin/components/managed-list";
import { getManagedAlbums } from "@/features/admin/queries";
import { formatDay } from "@/lib/time";
import { requireOrganizer } from "@/server/auth/guards";
import { canCreateEvents } from "@/server/auth/permissions";

export default async function ManagedAlbumsPage() {
  const viewer = await requireOrganizer("/admin/events");
  const albums = await getManagedAlbums(viewer);
  return (
    <AdminPage
      title="Albums"
      actions={
        canCreateEvents(viewer) ? (
          <ButtonLink variant="primary" href="/admin/events/new">
            New album
          </ButtonLink>
        ) : undefined
      }
    >
      <ManagedList
        kind="event"
        rows={albums.map(({ eventDate, location, ...album }) => ({
          ...album,
          meta: [eventDate && formatDay(eventDate), location]
            .filter(Boolean)
            .join(" · "),
        }))}
      />
    </AdminPage>
  );
}
