"use client";

import { deleteEvent } from "@/app/actions/events";
import { ResourceList } from "@/components/admin/ResourceList";
import { formatBytes } from "@/lib/format";

interface Event {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  visibility: "public" | "unlisted" | "auth_required";
  location: string | null;
  locationCity: string | null;
  eventDate: Date | null;
  mediaCount: number;
  totalSize: number;
  thumbnailUrl: string | null;
  isAdmin?: boolean;
}

const dateFmt = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

export default function EventsClient({ events }: { events: Event[] }) {
  return (
    <ResourceList
      noun="album"
      nounPlural="albums"
      createHref="/admin/events/new"
      deleteOne={deleteEvent}
      deleteWarning="Every photo in them is deleted too."
      rows={events.map((event) => ({
        id: event.id,
        name: event.name,
        viewHref: `/events/${event.slug}`,
        editHref: `/admin/events/${event.id}/edit`,
        visibility: event.visibility,
        thumbnailUrl: event.thumbnailUrl,
        meta: [
          event.eventDate ? dateFmt.format(new Date(event.eventDate)) : null,
          event.locationCity || event.location,
        ]
          .filter(Boolean)
          .join(" · "),
        count: event.mediaCount,
        countLabel: "photos",
        size: formatBytes(event.totalSize),
      }))}
    />
  );
}
