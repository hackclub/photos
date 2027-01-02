import { sql } from "drizzle-orm";
import { db } from "@/server/db";
import { media } from "@/server/db/schema";
import { logger } from "@/server/logger";
import {
  ensureDerivative,
  readObject,
  storeImagePlaceholder,
} from "./derivatives";
import { getDerivativeSourceTag } from "./thumbnail";

const CONCURRENCY = 3;

/**
 * Builds the grid thumbnails (and blur previews) for photos that predate the
 * derivative pipeline. A photo is done once its preview matches its moderation
 * state; failures are parked for a day so one broken file cannot block the rest.
 */
export async function warmDerivatives(options: {
  limit: number;
  deadline: number;
}) {
  const rows = await db
    .select({
      id: media.id,
      s3Key: media.s3Key,
      blurStatus: media.blurStatus,
    })
    .from(media)
    .where(
      sql`${media.mimeType} like 'image/%'
        and (${media.blurStatus} is null or ${media.blurStatus} <> 'pending')
        and ((${media.metadata}->>'blurDataURL') is null
          or (${media.metadata}->>'placeholderTag') is distinct from coalesce(${media.blurStatus}::text, 'none'))
        and ((${media.metadata}->>'derivativeErrorAt') is null
          or case when (${media.metadata}->>'derivativeErrorAt') ~ '^[0-9]{9,11}([.][0-9]{1,6})?$'
            then (${media.metadata}->>'derivativeErrorAt')::numeric < extract(epoch from now()) - 86400
            else true end)`,
    )
    .orderBy(sql`${media.uploadedAt} desc`)
    .limit(options.limit);

  const summary = { found: rows.length, built: 0, failed: 0 };
  let next = 0;
  async function worker() {
    while (next < rows.length && Date.now() < options.deadline) {
      const row = rows[next++];
      try {
        const tag = getDerivativeSourceTag(row.blurStatus);
        const largeKey = await ensureDerivative({
          mediaId: row.id,
          sourceKey: row.s3Key,
          tag,
          kind: "t",
        });
        // A thumbnail that already exists is not re-encoded, so it never
        // stored its preview; do it here or the photo would be picked forever.
        if (
          !(await storeImagePlaceholder(
            row.id,
            await readObject(largeKey),
            tag,
          ))
        ) {
          throw new Error("Could not save preview");
        }
        await ensureDerivative({
          mediaId: row.id,
          sourceKey: largeKey,
          tag,
          kind: "s",
        });
        await ensureDerivative({
          mediaId: row.id,
          sourceKey: row.s3Key,
          tag,
          kind: "d",
        });
        summary.built++;
      } catch (error) {
        summary.failed++;
        logger.warn({ mediaId: row.id, error }, "derivative warm-up failed");
        await db
          .update(media)
          .set({
            metadata: sql`coalesce(${media.metadata}, '{}'::jsonb) || jsonb_build_object('derivativeErrorAt', extract(epoch from now())::text)`,
          })
          .where(sql`${media.id} = ${row.id}`)
          .catch(() => undefined);
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return summary;
}
