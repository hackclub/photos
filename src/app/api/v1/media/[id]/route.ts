import { eq } from "drizzle-orm";
import { z } from "zod";
import { parseBody } from "@/features/api/list";
import { findApiMedia, toApiMedia } from "@/features/api/media";
import { reserveFor, resolveOwner } from "@/features/api/owner";
import { auditLog } from "@/server/audit";
import { db } from "@/server/db";
import { events, media } from "@/server/db/schema";
import { ensure } from "@/server/errors";
import { apiAdminRoute, apiRoute } from "@/server/http";
import { removeMedia } from "@/server/media/remove";

type Params = { id: string };

export const GET = apiRoute<Params>(
  "Reading media",
  async ({ params, auth }) => {
    const item = await findApiMedia(auth, params.id);
    ensure(item, "Media not found", 404);
    return { data: toApiMedia(item, auth) };
  },
);

const changes = z
  .strictObject({
    caption: z.string().max(2000).nullable(),
    /** Added to what's there. */
    metadata: z.record(z.string(), z.unknown()),
    eventId: z.guid(),
    uploadedById: z.string(),
    globalAdminOnlyDelete: z.boolean(),
  })
  .partial();

export const PATCH = apiAdminRoute<Params>(
  "Changing media",
  async ({ request, params, auth }) => {
    const { uploadedById, metadata, eventId, ...input } = await parseBody(
      request,
      changes,
    );
    const item = await findApiMedia(auth, params.id);
    ensure(item, "Media not found", 404);
    if (eventId) {
      const event = await db.$count(events, eq(events.id, eventId));
      ensure(event, "Event not found", 404);
    }
    const owner = uploadedById ? await resolveOwner(uploadedById) : null;
    await db
      .update(media)
      .set({
        ...input,
        eventId,
        uploadedById: owner?.userId ?? item.uploadedById,
        metadata: metadata ? { ...item.metadata, ...metadata } : undefined,
      })
      .where(eq(media.id, item.id));
    if (owner?.pending)
      await reserveFor(item.id, owner.pending, auth.viewer.id);
    await auditLog(auth.viewer.id, "update", "media", item.id, {
      apiKeyId: auth.keyId,
      changes: Object.keys({ ...input, metadata, eventId, uploadedById }),
    });
    const updated = await findApiMedia(auth, item.id);
    ensure(updated, "Media not found", 404);
    return { data: toApiMedia(updated, auth) };
  },
);

/** For good, with all its files. */
export const DELETE = apiAdminRoute<Params>(
  "Deleting media",
  async ({ params, auth }) => {
    const item = await findApiMedia(auth, params.id);
    ensure(item, "Media not found", 404);
    ensure(await removeMedia([item]), "Storage didn't delete it", 502);
    await auditLog(auth.viewer.id, "delete", "media", item.id, {
      apiKeyId: auth.keyId,
    });
    return new Response(null, { status: 204 });
  },
);
