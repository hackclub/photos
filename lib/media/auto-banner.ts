import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { media } from "@/lib/db/schema";
import { getMediaDisplayUrl } from "./urls";

/**
 * Picks a wide, safe photo to use as a page banner when none was uploaded.
 * The choice is "random" but stable: it is ordered by a hash of the photo id,
 * so the banner only changes when the album's photos do. Pass event ids; a
 * folder passes the ids of the albums inside it.
 */
export async function pickAutoBanner(eventIds: string[]) {
  if (eventIds.length === 0) return null;
  const rows = (await db.execute(sql`
    select id, blur_status from ${media}
    where event_id in (${sql.join(
      eventIds.map((id) => sql`${id}`),
      sql`, `,
    )})
      and mime_type like 'image/%'
      and (blur_status is null or blur_status <> 'pending')
      and width >= 1200 and width >= height * 1.4
    order by md5(id::text)
    limit 1
  `)) as unknown as { id: string; blur_status: string | null }[];
  const photo = rows[0];
  if (!photo) return null;
  return getMediaDisplayUrl(
    photo.id,
    "jpg",
    photo.blur_status === "approved" ? "approved" : null,
  );
}
