import { eq } from "drizzle-orm";
import { canViewEvent, eventAccess } from "@/server/auth/permissions";
import type { Viewer } from "@/server/auth/viewer";
import { db } from "@/server/db";
import { media } from "@/server/db/schema";
import { ensure } from "@/server/errors";

/** A photo this person may see, with its album. Throws otherwise. */
export async function visibleMedia(viewer: Viewer | null, mediaId: string) {
  const item = await db.query.media.findFirst({
    where: eq(media.id, mediaId),
    columns: { exifData: false, metadata: false },
    with: {
      event: {
        columns: { ...eventAccess, slug: true, allowPublicSharing: true },
      },
    },
  });
  ensure(item, "Media not found", 404);
  ensure(
    await canViewEvent(viewer, item.event),
    viewer ? "Forbidden" : "Unauthorized",
    viewer ? 403 : 401,
  );
  return item;
}
