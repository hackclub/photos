import { and, eq, isNull, ne, or } from "drizzle-orm";
import { db } from "@/lib/db";
import { media } from "@/lib/db/schema";
import type { ZipSource } from "@/lib/zip/build";
import { zipNames } from "@/lib/zip/names";

/**
 * What goes in a zip of an album or of someone's uploads. A blurred photo's key
 * is the blurred copy, and photos that are still being looked at stay out.
 */
export async function filesFor(
  from: { eventId: string } | { uploadedBy: string },
  folder = "",
) {
  const rows = await db
    .select({
      id: media.id,
      filename: media.filename,
      mimeType: media.mimeType,
      fileSize: media.fileSize,
      key: media.s3Key,
      takenAt: media.takenAt,
      uploadedAt: media.uploadedAt,
    })
    .from(media)
    .where(
      and(
        "eventId" in from
          ? eq(media.eventId, from.eventId)
          : eq(media.uploadedById, from.uploadedBy),
        or(isNull(media.blurStatus), ne(media.blurStatus, "pending")),
      ),
    )
    .orderBy(media.id);
  const names = zipNames(rows, folder);
  const files: ZipSource[] = rows.map((row) => ({
    id: row.id,
    key: row.key,
    path: names.get(row.id) as string,
    date: (row.takenAt ?? row.uploadedAt).getTime(),
  }));
  return { files, bytes: rows.reduce((sum, row) => sum + row.fileSize, 0) };
}
