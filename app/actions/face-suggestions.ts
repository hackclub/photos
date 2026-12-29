"use server";

import { and, desc, eq } from "drizzle-orm";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { faceMatchSuggestions } from "@/lib/db/schema";
import { can, getUserContext } from "@/lib/policy";

/** No target-user argument: even administrators can only fetch their own inbox. */
export async function getMyFaceSuggestions() {
  const session = await getSession();
  const user = await getUserContext(session?.id);
  if (!user) throw new Error("Unauthorized");
  const pending = await db.query.faceMatchSuggestions.findMany({
    where: and(
      eq(faceMatchSuggestions.userId, user.id),
      eq(faceMatchSuggestions.status, "pending"),
    ),
    with: { media: { with: { event: true } } },
    orderBy: [desc(faceMatchSuggestions.createdAt)],
  });
  const visible = await Promise.all(
    pending.map(async (suggestion) =>
      (await can(user, "view", "event", suggestion.media.eventId))
        ? {
            id: suggestion.id,
            mediaId: suggestion.mediaId,
            filename: suggestion.media.filename,
            width: suggestion.media.width,
            height: suggestion.media.height,
            album: suggestion.media.event.name,
            slug: suggestion.media.event.slug,
          }
        : null,
    ),
  );
  return visible.filter((item) => item !== null);
}
