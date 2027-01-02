"use client";

import { IconPencil } from "@tabler/icons-react";
import Link from "next/link";
import { AlbumGrid } from "./albums-view";
import { Lead } from "@/features/gallery/components/lead";
import { PhotoLibrary } from "@/features/gallery/components/photo-library";
import { buttonClass } from "@/components/ui/button-class";
import type { AlbumCard } from "@/features/albums/queries";
import type { MediaItem } from "@/lib/media-types";

export default function SeriesDetailClient({
  series,
  albums,
  canEdit,
  viewer,
  initialItems,
  initialCursor,
  initialPhotoId,
}: {
  series: {
    id: string;
    name: string;
    description: string | null;
    visibility: "public" | "auth_required" | "unlisted";
    slug: string;
    bannerUrl: string | null;
  };
  albums: AlbumCard[];
  canEdit: boolean;
  viewer: { id: string; isAdmin: boolean } | null;
  initialItems: MediaItem[];
  initialCursor: string | null;
  initialPhotoId?: string;
}) {
  return (
    <>
      <div className="px-1 sm:px-2">
        <Lead
          title={series.name}
          self={`/series/${series.slug}`}
          back={{ href: "/series", label: "Folders" }}
          banner={series.bannerUrl}
          locked={series.visibility !== "public"}
          description={series.description}
          meta={
            <span>
              {albums.length} {albums.length === 1 ? "album" : "albums"}
            </span>
          }
          actions={
            canEdit ? (
              <Link
                prefetch={false}
                href={`/admin/series/${series.id}/edit`}
                className={buttonClass("secondary")}
              >
                <IconPencil size={18} stroke={2.5} />
                Edit
              </Link>
            ) : undefined
          }
        />
      </div>
      {albums.length > 0 ? (
        <div className="pb-4 pt-3">
          <AlbumGrid albums={albums} />
        </div>
      ) : null}

      <PhotoLibrary
        initialItems={initialItems}
        initialCursor={initialCursor}
        scope={{ kind: "series", seriesId: series.id }}
        viewer={viewer}
        initialPhotoId={initialPhotoId}
        empty={{
          title: "No photos yet",
          description: "Nobody has added any to these albums.",
        }}
      />
    </>
  );
}
