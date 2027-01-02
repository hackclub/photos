import "server-only";
import { and, desc, eq, isNull, like, sql } from "drizzle-orm";
import { APP_URL } from "@/lib/constants";
import { mediaOriginalUrl, mediaThumbnailUrl } from "@/lib/media-urls";
import { validCoordinates } from "@/lib/metadata-quality";
import { withoutLocation } from "@/lib/without-location";
import type { ApiKeyAuth } from "@/server/auth/api-key";
import { db } from "@/server/db";
import { events, media } from "@/server/db/schema";

type Row = typeof media.$inferSelect & {
  event: { name: string; slug: string };
};

/** Location and bookkeeping are only for admin keys. */
export function toApiMedia(row: Row, { isAdmin }: Pick<ApiKeyAuth, "isAdmin">) {
  const hasThumbnail = row.thumbnailS3Key || row.mimeType.startsWith("image/");
  return {
    id: row.id,
    event: { id: row.eventId, name: row.event.name, slug: row.event.slug },
    filename: row.filename,
    mimeType: row.mimeType,
    fileSize: row.fileSize,
    width: row.width,
    height: row.height,
    duration: row.duration,
    caption: row.caption,
    takenAt: row.takenAt,
    uploadedAt: row.uploadedAt,
    url: APP_URL + mediaOriginalUrl(row.id),
    thumbnailUrl: hasThumbnail
      ? APP_URL + mediaThumbnailUrl(row.id, "md", row.blurStatus)
      : null,
    location: validCoordinates(row.latitude, row.longitude)
      ? { latitude: row.latitude, longitude: row.longitude }
      : null,
    exif: isAdmin ? row.exifData : withoutLocation(row.exifData),
    ...(isAdmin
      ? {
          uploadedById: row.uploadedById,
          globalAdminOnlyDelete: row.globalAdminOnlyDelete,
          metadata: row.metadata,
        }
      : {}),
  };
}

const withEvent = {
  event: { columns: { name: true, slug: true, visibility: true } },
} as const;

/** What a key may read: public photos that were never blurred, or everything. */
const readable = ({ isAdmin }: Pick<ApiKeyAuth, "isAdmin">) =>
  isAdmin
    ? undefined
    : and(
        isNull(media.blurStatus),
        sql`${media.eventId} in (select id from events where visibility = 'public')`,
      );

export async function findApiMedia(auth: ApiKeyAuth, mediaId: string) {
  return db.query.media.findFirst({
    where: and(eq(media.id, mediaId), readable(auth)),
    with: withEvent,
  });
}

export async function listApiMedia(
  auth: ApiKeyAuth,
  query: {
    event?: string;
    type?: "photo" | "video";
    random: boolean;
    limit: number;
    offset: number;
  },
) {
  const { event, type, random, limit, offset } = query;
  const rows = await db.query.media.findMany({
    where: and(
      readable(auth),
      type
        ? like(media.mimeType, type === "photo" ? "image/%" : "video/%")
        : undefined,
      event
        ? sql`${media.eventId} in ${db
            .select({ id: events.id })
            .from(events)
            .where(eq(events.slug, event))}`
        : undefined,
    ),
    orderBy: random ? sql`random()` : desc(media.uploadedAt),
    limit,
    offset: random ? 0 : offset,
    with: withEvent,
  });
  return rows.map((row) => toApiMedia(row, auth));
}
