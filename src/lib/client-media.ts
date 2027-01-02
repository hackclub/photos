import type { MediaItem } from "./media-types";
import { mediaDisplayUrl, mediaThumbnailUrl } from "./media-urls";
import { validCoordinates } from "./metadata-quality";
import { readBlurDataURL } from "./placeholder";
import { toPublicUser } from "./user-display";

type MediaRow = Pick<
  MediaItem,
  "id" | "filename" | "mimeType" | "width" | "height" | "duration" | "caption"
> & {
  uploadedAt: Date;
  takenAt: Date | null;
  latitude: number | null;
  longitude: number | null;
  thumbnailS3Key: string | null;
  blurStatus: string | null;
  metadata: unknown;
  event: MediaItem["event"];
  uploadedBy: Parameters<typeof toPublicUser>[0];
  likeCount?: number;
  canDelete?: boolean;
};

export function toClientMedia(row: MediaRow): MediaItem {
  const isImage = row.mimeType.startsWith("image/");
  const hasThumbnail = isImage || row.thumbnailS3Key !== null;
  // Some cameras write empty GPS tags, which were saved as NaN.
  const placed = validCoordinates(row.latitude, row.longitude);
  const { color } = (row.metadata ?? {}) as { color?: string | null };
  return {
    id: row.id,
    filename: row.filename,
    mimeType: row.mimeType,
    width: row.width,
    height: row.height,
    duration: row.duration,
    uploadedAt: row.uploadedAt.toISOString(),
    takenAt: (row.takenAt ?? row.uploadedAt).toISOString(),
    caption: row.caption,
    latitude: placed ? row.latitude : null,
    longitude: placed ? row.longitude : null,
    likeCount: row.likeCount ?? 0,
    canDelete: row.canDelete ?? false,
    thumbnailUrl: hasThumbnail
      ? mediaThumbnailUrl(row.id, "sm", row.blurStatus)
      : null,
    thumbnailLargeUrl: hasThumbnail
      ? mediaThumbnailUrl(row.id, "md", row.blurStatus)
      : null,
    displayUrl: isImage ? mediaDisplayUrl(row.id, row.blurStatus) : null,
    color: color ?? null,
    blurDataURL: readBlurDataURL(row.metadata, row.blurStatus),
    event: {
      id: row.event.id,
      name: row.event.name,
      slug: row.event.slug,
    },
    uploadedBy: toPublicUser(row.uploadedBy),
  };
}
