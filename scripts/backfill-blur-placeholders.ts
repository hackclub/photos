import { sql } from "drizzle-orm";
import { db } from "../src/server/db";
import { media } from "../src/server/db/schema";
import {
  ensureDerivative,
  readObject,
  storeImagePlaceholder,
} from "../src/server/media/derivatives";
import { getDerivativeSourceTag } from "../src/server/media/thumbnail";

// Dry-run by default. Deliberately separate generation from normal gallery reads.
const write = process.argv.includes("--write");
const host = new URL(process.env.DATABASE_URL ?? "postgres://localhost")
  .hostname;
if (
  write &&
  !["localhost", "127.0.0.1", "::1"].includes(host) &&
  !process.argv.includes("--allow-remote")
) {
  throw new Error(
    "Remote database: review the dry run, then explicitly pass --write --allow-remote.",
  );
}
let cursor = "";
let count = 0;
let failures = 0;
for (;;) {
  const rows = await db
    .select({
      id: media.id,
      s3Key: media.s3Key,
      blurStatus: media.blurStatus,
    })
    .from(media)
    .where(sql`
    ${media.mimeType} like 'image/%'
    and (${media.blurStatus} is null or ${media.blurStatus} <> 'pending')
    and ((${media.metadata}->>'blurDataURL') is null
      or (${media.metadata}->>'placeholderTag') is distinct from coalesce(${media.blurStatus}::text, 'none'))
    ${cursor ? sql`and ${media.id} > ${cursor}::uuid` : sql``}
  `)
    .orderBy(media.id)
    .limit(50);
  if (!rows.length) break;
  for (const row of rows) {
    count++;
    if (write) {
      try {
        const tag = getDerivativeSourceTag(row.blurStatus);
        const key = await ensureDerivative({
          mediaId: row.id,
          sourceKey: row.s3Key,
          tag,
          kind: "t",
        });
        if (
          !(await storeImagePlaceholder(row.id, await readObject(key), tag))
        ) {
          throw new Error("Could not save preview");
        }
      } catch {
        failures++;
        console.error(`Could not create preview for ${row.id}`);
      }
    }
  }
  cursor = rows.at(-1)!.id;
}
console.log(
  `${write ? "Processed" : "Would process"} ${count} photos; ${failures} failures. Database host: ${host}.`,
);
process.exit(failures ? 1 : 0);
