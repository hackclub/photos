"use server";

import { desc, eq, sql } from "drizzle-orm";
import { getMediaThumbnailUrl } from "@/lib/media-urls";
import { readBlurDataURL } from "@/lib/placeholder";
import { getAccessibleEventIds, getUserContext } from "@/server/auth/policy";
import { getSession } from "@/server/auth/session";
import { db } from "@/server/db";
import {
  eventParticipants,
  facePrivacyPreferences,
  media,
} from "@/server/db/schema";
import { getAssetProxyUrl } from "@/server/media/storage";

export type ProfileAlbum = {
  id: string;
  name: string;
  slug: string;
  eventDate: string | null;
  location: string | null;
  cover: string | null;
  coverBlurDataURL: string | null;
  /** Width by height. */
  coverRatio?: number;
  visibility: "public" | "auth_required" | "unlisted";
};

/** Albums a user participates in that the viewer is allowed to see. */
export async function getUserAlbums(userId: string): Promise<ProfileAlbum[]> {
  const session = await getSession();
  const ctx = await getUserContext(session?.id);
  if (ctx?.isBanned) return [];
  const privacy = await db.query.facePrivacyPreferences.findFirst({
    where: eq(facePrivacyPreferences.userId, userId),
    columns: { hideProfile: true },
  });
  if (privacy?.hideProfile && ctx?.id !== userId && !ctx?.isGlobalAdmin) {
    return [];
  }

  const rows = await db.query.eventParticipants.findMany({
    where: eq(eventParticipants.userId, userId),
    orderBy: [desc(eventParticipants.joinedAt)],
    limit: 500,
    with: { event: true },
  });
  const events = rows.map((row) => row.event).filter(Boolean);
  const accessible = await getAccessibleEventIds(ctx?.id, events);
  const visible = events.filter((event) => accessible.has(event.id));
  if (visible.length === 0) return [];

  const latest = (await db.execute(sql`
    select distinct on (event_id) id, event_id, blur_status, width, height,
      metadata->>'blurDataURL' as blur_data_url,
      metadata->>'placeholderTag' as placeholder_tag
    from ${media}
    where event_id in (${sql.join(
      visible.map((event) => sql`${event.id}`),
      sql`, `,
    )})
      and mime_type like 'image/%'
      and (blur_status is null or blur_status <> 'pending')
    order by event_id, coalesce(taken_at, uploaded_at) desc
  `)) as unknown as {
    id: string;
    event_id: string;
    blur_status: string | null;
    width: number | null;
    height: number | null;
    blur_data_url: string | null;
    placeholder_tag: string | null;
  }[];
  const latestByEvent = new Map(latest.map((row) => [row.event_id, row]));

  return visible.map((event) => {
    const photo = latestByEvent.get(event.id);
    return {
      id: event.id,
      name: event.name,
      slug: event.slug,
      eventDate: event.eventDate ? event.eventDate.toISOString() : null,
      location:
        [event.locationCity, event.locationCountry]
          .filter(Boolean)
          .join(", ") || event.location,
      cover: event.bannerS3Key
        ? getAssetProxyUrl("event-banner", event.id)
        : photo
          ? getMediaThumbnailUrl(
              photo.id,
              "sm",
              null,
              photo.blur_status ?? "none",
            )
          : null,
      coverRatio:
        !event.bannerS3Key && photo?.width && photo.height
          ? photo.width / photo.height
          : undefined,
      coverBlurDataURL:
        !event.bannerS3Key && photo
          ? readBlurDataURL(
              {
                blurDataURL: photo.blur_data_url,
                placeholderTag: photo.placeholder_tag,
              },
              photo.blur_status,
            )
          : null,
      visibility: event.visibility,
    };
  });
}
