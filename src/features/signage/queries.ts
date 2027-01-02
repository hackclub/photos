import "server-only";
import { and, desc, eq, inArray, like, sql } from "drizzle-orm";
import { z } from "zod";
import { notUnderReview } from "@/features/gallery/queries";
import { mediaDisplayUrl } from "@/lib/media-urls";
import { publicUserColumns, toPublicUser } from "@/lib/user-display";
import { eventVisibleTo, seriesVisibleTo } from "@/server/auth/permissions";
import { db } from "@/server/db";
import { events, media, series } from "@/server/db/schema";
import { defineQuery, nothing } from "@/server/query";

export const signageQueries = {
  /** Photos for a big screen: shuffled, or the newest. */
  slides: defineQuery(
    z.object({
      order: z.enum(["random", "newest"]),
      seriesId: z.guid().optional(),
      eventId: z.guid().optional(),
      limit: z.number().int().min(1).max(100),
    }),
    async (viewer, { order, seriesId, eventId, limit }) => {
      const albums = db
        .select({ id: events.id })
        .from(events)
        .where(
          and(
            eventVisibleTo(viewer),
            eventId ? eq(events.id, eventId) : undefined,
            seriesId ? eq(events.seriesId, seriesId) : undefined,
          ),
        );
      const rows = await db.query.media.findMany({
        where: and(
          like(media.mimeType, "image/%"),
          notUnderReview,
          inArray(media.eventId, albums),
        ),
        orderBy: order === "random" ? sql`random()` : desc(media.uploadedAt),
        limit,
        columns: { id: true, caption: true, blurStatus: true },
        with: { uploadedBy: { columns: publicUserColumns } },
      });
      return rows.map((row) => ({
        id: row.id,
        caption: row.caption,
        src: mediaDisplayUrl(row.id, row.blurStatus),
        uploadedBy: toPublicUser(row.uploadedBy),
      }));
    },
  ),

  /** What a slideshow can be limited to. */
  slideSources: defineQuery(nothing, async (viewer) => {
    const [folders, albums] = await Promise.all([
      db
        .select({ id: series.id, name: series.name })
        .from(series)
        .where(seriesVisibleTo(viewer))
        .orderBy(desc(series.createdAt)),
      db
        .select({ id: events.id, name: events.name, seriesId: events.seriesId })
        .from(events)
        .where(eventVisibleTo(viewer))
        .orderBy(desc(events.createdAt)),
    ]);
    return { folders, albums };
  }),
};
