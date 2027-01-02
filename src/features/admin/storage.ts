import "server-only";
import { eq, inArray, or, sql } from "drizzle-orm";
import { forEachLimit } from "@/lib/concurrency";
import { isSupportedImage } from "@/lib/media-files";
import {
  assessMetadataQuality,
  persistedMetadataOverride,
} from "@/lib/metadata-quality";
import { db } from "@/server/db";
import {
  blurRequests,
  dataExports,
  events,
  media,
  series,
  zipBuilds,
} from "@/server/db/schema";
import { withJobLease } from "@/server/jobs/lease";
import { logger } from "@/server/logger";
import { type ExifData, extractExifData, mergeExif } from "@/server/media/exif";
import { isGhostKey } from "@/server/media/ghost-files";
import { openImage } from "@/server/media/images";
import { posterKey } from "@/server/media/keys";
import {
  deleteObjects,
  getObject,
  listObjects,
  readBody,
} from "@/server/media/storage";
import { readStoredVideoMetadata } from "@/server/media/video-metadata";

// --------------------------------------------------------------- usage ----

const GROUPS = {
  photos: /^(media\/[^/]+\/(?!thumbnail)|events\/)/,
  thumbnails: /^(media\/[^/]+\/thumbnail|thumbnails\/|derived\/)/,
  exports: /^exports\//,
  banners: /^(series|banners)\//,
  other: /^/,
};
type Group = keyof typeof GROUPS;
type Usage = { size: number; count: number };

const STATS_GOOD_FOR_MS = 5 * 60_000;
let lastScan: { at: number; result: ReturnType<typeof countFiles> } | null =
  null;

async function countFiles() {
  const total: Usage = { size: 0, count: 0 };
  const groups = Object.fromEntries(
    Object.keys(GROUPS).map((name) => [name, { size: 0, count: 0 }]),
  ) as Record<Group, Usage>;
  let cursor: string | undefined;
  do {
    const page = await listObjects(cursor);
    for (const { Key = "", Size = 0 } of page.objects) {
      const name = (Object.keys(GROUPS) as Group[]).find((group) =>
        GROUPS[group].test(Key),
      );
      for (const usage of [total, groups[name ?? "other"]]) {
        usage.size += Size;
        usage.count++;
      }
    }
    cursor = page.cursor;
  } while (cursor);
  return { total, groups };
}

/** Lists the whole bucket, so it's only done once in a while. */
export function scanStorage() {
  if (!lastScan || Date.now() - lastScan.at > STATS_GOOD_FOR_MS) {
    const result = countFiles();
    lastScan = { at: Date.now(), result };
    result.catch(() => {
      lastScan = null;
    });
  }
  return lastScan.result;
}

// --------------------------------------------------------- ghost files ----

const DAY_MS = 24 * 60 * 60_000;
const MEDIA_KEY = /^(?:media|derived)\/([0-9a-f-]{36})\//i;

/** Which of these files still belong to something. */
async function findOwners(keys: string[]) {
  const mediaIds = [
    ...new Set(keys.flatMap((key) => MEDIA_KEY.exec(key)?.[1] ?? [])),
  ];
  const inKeys = (column: Parameters<typeof inArray>[0]) =>
    inArray(column, keys);
  const [photos, blurs, ...others] = await Promise.all([
    db
      .select({
        id: media.id,
        s3Key: media.s3Key,
        thumbnail: media.thumbnailS3Key,
        original: media.originalS3Key,
        originalThumbnail: media.originalThumbnailS3Key,
        blurred: media.blurredS3Key,
        blurredThumbnail: media.blurredThumbnailS3Key,
      })
      .from(media)
      .where(
        or(
          mediaIds.length ? inArray(media.id, mediaIds) : undefined,
          inKeys(media.s3Key),
          inKeys(media.thumbnailS3Key),
          inKeys(media.originalS3Key),
          inKeys(media.originalThumbnailS3Key),
          inKeys(media.blurredS3Key),
          inKeys(media.blurredThumbnailS3Key),
        ),
      ),
    db
      .select({
        key: blurRequests.blurredS3Key,
        thumbnail: blurRequests.blurredThumbnailS3Key,
      })
      .from(blurRequests)
      .where(
        or(
          inKeys(blurRequests.blurredS3Key),
          inKeys(blurRequests.blurredThumbnailS3Key),
        ),
      ),
    ...[
      events.bannerS3Key,
      series.bannerS3Key,
      dataExports.s3Key,
      zipBuilds.s3Key,
    ].map((column) =>
      db.select({ key: column }).from(column.table).where(inKeys(column)),
    ),
  ]);
  const owned = new Set<string>();
  for (const row of [...photos, ...blurs, ...others.flat()]) {
    for (const key of Object.values(row)) if (key) owned.add(String(key));
  }
  for (const { id } of photos) owned.add(posterKey(id));
  return { owned, liveIds: new Set(photos.map((photo) => photo.id)) };
}

/** Deletes files nothing points at. Comes back with a cursor when there's more. */
export async function cleanUpFiles({
  cursor,
  minAgeMs = DAY_MS,
  budgetMs = 15_000,
}: {
  cursor?: string;
  /** Younger files may be uploads that aren't finished yet. */
  minAgeMs?: number;
  budgetMs?: number;
}) {
  const started = Date.now();
  let checked = 0;
  let deleted = 0;
  let next = cursor;
  do {
    const page = await listObjects(next);
    const keys = page.objects.flatMap(({ Key, LastModified }) =>
      Key && LastModified && LastModified.getTime() < started - minAgeMs
        ? Key
        : [],
    );
    if (keys.length) {
      const { owned, liveIds } = await findOwners(keys);
      const ghosts = keys.filter((key) => isGhostKey(key, owned, liveIds));
      await deleteObjects(ghosts);
      deleted += ghosts.length;
    }
    checked += page.objects.length;
    next = page.cursor;
  } while (next && Date.now() - started < budgetMs);
  logger.info({ checked, deleted, next }, "ghost file cleanup finished");
  return { checked, deleted, nextCursor: next };
}

// -------------------------------------------------------- reading again ----

const REPAIR_BATCH = 100;
const REPAIR_BUDGET_MS = 4 * 60_000;
/** Metadata is at the start of an image, but sometimes not at the very start. */
const IMAGE_BYTES = [2, 8].map((mb) => mb * 1024 * 1024);

async function readStoredImageMetadata(key: string) {
  let found: ExifData | null = null;
  for (const bytes of IMAGE_BYTES) {
    const { Body } = await getObject(key, { Range: `bytes=0-${bytes - 1}` });
    const start = await readBody(Body, bytes);
    const [exif, size] = await Promise.all([
      extractExifData(start),
      openImage(start, { failOn: "none" })
        .metadata()
        .catch(() => null),
    ]);
    found = mergeExif(found, exif, {
      width: size?.width,
      height: size?.height,
    });
    const complete =
      found?.width && (found.dateTimeOriginal || found.make || found.model);
    if (complete || start.length < bytes) break;
  }
  return found;
}

/** Reads the metadata of older uploads again, a batch at a time. */
export async function repairMetadata(cursor?: string) {
  const started = Date.now();
  const rows = await db.query.media.findMany({
    where: cursor ? sql`${media.id} > ${cursor}::uuid` : undefined,
    orderBy: [media.id],
    limit: REPAIR_BATCH,
    with: {
      event: { columns: { eventDate: true, latitude: true, longitude: true } },
    },
  });
  const summary = { checked: 0, repaired: 0, skipped: 0, failed: 0 };
  let last = cursor;
  await forEachLimit(
    rows,
    4,
    async (row) => {
      summary.checked++;
      if (!last || row.id > last) last = row.id;
      const isVideo = row.mimeType.startsWith("video/");
      if (!isVideo && !isSupportedImage(row.mimeType)) {
        summary.skipped++;
        return;
      }
      try {
        // A blurred copy has no metadata; the original does.
        const key = row.originalS3Key ?? row.s3Key;
        const exif = mergeExif(
          row.exifData,
          isVideo
            ? await readStoredVideoMetadata(key)
            : await readStoredImageMetadata(key),
        );
        const quality = assessMetadataQuality({
          exif,
          uploadedAt: row.uploadedAt,
          album: row.event,
          override: persistedMetadataOverride(row.metadata),
        });
        await db
          .update(media)
          .set({
            exifData: exif,
            takenAt: quality.takenAt,
            latitude: quality.latitude,
            longitude: quality.longitude,
            width: row.width ?? exif?.width,
            height: row.height ?? exif?.height,
            duration: exif?.duration ?? row.duration,
            metadata: {
              ...row.metadata,
              metadataQuality: quality.metadataQuality,
            },
          })
          .where(eq(media.id, row.id));
        summary.repaired++;
      } catch (error) {
        summary.failed++;
        logger.error(`Reading the metadata of ${row.id} again failed`, error);
      }
    },
    () => Date.now() - started < REPAIR_BUDGET_MS,
  );
  const done = rows.length < REPAIR_BATCH && summary.checked === rows.length;
  return { ...summary, nextCursor: done ? undefined : last };
}

/** Runs one of the above, unless it already is somewhere. */
export async function runExclusively<T>(name: string, run: () => Promise<T>) {
  const result = await withJobLease(name, 300, run);
  return result.acquired ? result.value : null;
}
