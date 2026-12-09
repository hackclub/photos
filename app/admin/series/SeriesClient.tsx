"use client";

import { deleteSeries } from "@/app/actions/series";
import { ResourceList } from "@/components/admin/ResourceList";
import { formatBytes } from "@/lib/format";

interface Series {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  visibility: "public" | "unlisted" | "auth_required";
  eventCount: number;
  totalPhotos: number;
  totalSize: number;
  thumbnailUrl: string | null;
}

export default function SeriesClient({ series }: { series: Series[] }) {
  return (
    <ResourceList
      noun="folder"
      nounPlural="folders"
      createHref="/admin/series/new"
      deleteOne={deleteSeries}
      deleteWarning="Albums inside are kept and become standalone."
      rows={series.map((s) => ({
        id: s.id,
        name: s.name,
        viewHref: `/series/${s.slug}`,
        editHref: `/admin/series/${s.id}/edit`,
        visibility: s.visibility,
        thumbnailUrl: s.thumbnailUrl,
        meta: `${s.eventCount} albums`,
        count: s.totalPhotos,
        countLabel: "photos",
        size: formatBytes(s.totalSize),
      }))}
    />
  );
}
