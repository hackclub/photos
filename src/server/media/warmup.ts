import { eq, sql } from "drizzle-orm";
import { forEachLimit } from "@/lib/concurrency";
import { db } from "@/server/db";
import { media } from "@/server/db/schema";
import { logger } from "@/server/logger";
import { ensureDerivatives, readImage, storePlaceholder } from "./derivatives";
import { blurTag } from "./keys";

/** A photo that failed is left alone for a day, so it can't hold up the rest. */
const needsWarmup = sql`${media.mimeType} like 'image/%'
  and ${media.blurStatus} is distinct from 'pending'
  and (${media.metadata}->>'blurDataURL' is null
    or ${media.metadata}->>'placeholderTag' is distinct from coalesce(${media.blurStatus}::text, 'none'))
  and (${media.metadata}->>'derivativeErrorAt' is null
    or case when ${media.metadata}->>'derivativeErrorAt' ~ '^[0-9]{9,11}([.][0-9]{1,6})?$'
      then (${media.metadata}->>'derivativeErrorAt')::numeric < extract(epoch from now()) - 86400
      else true end)`;

/** Makes the sizes and previews of photos that don't have them yet. */
export async function warmDerivatives(limit: number, deadline: number) {
  const rows = await db
    .select({ id: media.id, s3Key: media.s3Key, blurStatus: media.blurStatus })
    .from(media)
    .where(needsWarmup)
    .orderBy(sql`${media.uploadedAt} desc`)
    .limit(limit);
  const summary = { found: rows.length, built: 0, failed: 0 };
  await forEachLimit(
    rows,
    3,
    async ({ id, s3Key, blurStatus }) => {
      const tag = blurTag(blurStatus);
      try {
        const grid = await ensureDerivatives(id, tag, s3Key);
        // A size that was already there didn't store its preview.
        if (!(await storePlaceholder(id, await readImage(grid), tag))) {
          throw new Error("Could not save preview");
        }
        summary.built++;
      } catch (error) {
        summary.failed++;
        logger.warn({ mediaId: id, error }, "derivative warm-up failed");
        await db
          .update(media)
          .set({
            metadata: sql`coalesce(${media.metadata}, '{}'::jsonb) || jsonb_build_object('derivativeErrorAt', extract(epoch from now())::text)`,
          })
          .where(eq(media.id, id))
          .catch(() => undefined);
      }
    },
    () => Date.now() < deadline,
  );
  return summary;
}
