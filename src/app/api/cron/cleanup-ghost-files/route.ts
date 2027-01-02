import {
  type _Object,
  ListObjectsV2Command,
  type ListObjectsV2CommandOutput,
} from "@aws-sdk/client-s3";
import { inArray, or } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/server/db";
import {
  blurRequests,
  dataExports,
  events,
  media,
  series,
  zipBuilds,
} from "@/server/db/schema";
import { acquireJobLease } from "@/server/jobs/lease";
import { pruneExpired } from "@/server/jobs/prune";
import { logger, serializeError } from "@/server/logger";
import { isGhostKey } from "@/server/media/ghost-files";
import { deleteFromS3Batch, s3Client } from "@/server/media/storage";
export const maxDuration = 300;
// Media and its generated images share a UUID path, so cleanup can tell a
// deleted photo's leftovers from files still owned by a live row.
const MANAGED_KEY = /^(?:media|derived)\/([0-9a-f-]{36})\//i;
export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  if (
    !process.env.CRON_SECRET ||
    authHeader !== `Bearer ${process.env.CRON_SECRET}`
  ) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  const lease = await acquireJobLease("ghost-file-cleanup", 300);
  if (!lease) {
    return NextResponse.json(
      { error: "Ghost file cleanup is already running" },
      { status: 409 },
    );
  }
  const { searchParams } = new URL(req.url);
  const force = searchParams.get("force") === "true";
  const cursor = searchParams.get("cursor") || undefined;

  try {
    logger.info({ cursor, force }, "ghost file cleanup started");
    let continuationToken: string | undefined = cursor;
    let totalChecked = 0;
    let totalDeleted = 0;
    const deletedKeys: string[] = [];
    const safetyThreshold = force
      ? new Date(Date.now())
      : new Date(Date.now() - 24 * 60 * 60 * 1000);

    const startTime = Date.now();
    const TIME_LIMIT = 15 * 1000; // 15 seconds

    do {
      if (Date.now() - startTime > TIME_LIMIT) {
        logger.info(
          { checked: totalChecked, deleted: totalDeleted },
          "ghost file cleanup time limit reached",
        );
        break;
      }

      const command: ListObjectsV2Command = new ListObjectsV2Command({
        Bucket: process.env.S3_BUCKET_NAME!,
        ContinuationToken: continuationToken,
      });
      const response = (await s3Client.send(
        command,
      )) as ListObjectsV2CommandOutput;
      const contents = response.Contents || [];
      if (contents.length === 0) {
        break;
      }
      const candidates = contents.filter(
        (obj: _Object) =>
          obj.Key && obj.LastModified && obj.LastModified < safetyThreshold,
      );
      if (candidates.length > 0) {
        const candidateKeys = candidates.map((c: _Object) => c.Key!);
        const candidateMediaIds = candidateKeys
          .map((key) => MANAGED_KEY.exec(key)?.[1])
          .filter((id): id is string => Boolean(id));
        const foundKeys = new Set<string>();
        const mediaKeys = await db
          .select({
            id: media.id,
            s3Key: media.s3Key,
            thumbnailS3Key: media.thumbnailS3Key,
            originalS3Key: media.originalS3Key,
            originalThumbnailS3Key: media.originalThumbnailS3Key,
            blurredS3Key: media.blurredS3Key,
            blurredThumbnailS3Key: media.blurredThumbnailS3Key,
          })
          .from(media)
          .where(
            or(
              inArray(media.s3Key, candidateKeys),
              inArray(media.thumbnailS3Key, candidateKeys),
              inArray(media.originalS3Key, candidateKeys),
              inArray(media.originalThumbnailS3Key, candidateKeys),
              inArray(media.blurredS3Key, candidateKeys),
              inArray(media.blurredThumbnailS3Key, candidateKeys),
              candidateMediaIds.length
                ? inArray(media.id, candidateMediaIds)
                : undefined,
            ),
          );
        for (const item of mediaKeys) {
          // Canonical poster key may exist even when the column was never filled.
          const { id, ...keys } = item;
          foundKeys.add(`media/${id}/thumbnail.jpg`);
          for (const key of Object.values(keys)) {
            if (key) foundKeys.add(key);
          }
        }
        const blurKeys = await db
          .select({
            blurredS3Key: blurRequests.blurredS3Key,
            blurredThumbnailS3Key: blurRequests.blurredThumbnailS3Key,
          })
          .from(blurRequests)
          .where(
            or(
              inArray(blurRequests.blurredS3Key, candidateKeys),
              inArray(blurRequests.blurredThumbnailS3Key, candidateKeys),
            ),
          );
        for (const item of blurKeys) {
          for (const key of Object.values(item)) {
            if (key) foundKeys.add(key);
          }
        }
        const eventBannerKeys = await db
          .select({ key: events.bannerS3Key })
          .from(events)
          .where(inArray(events.bannerS3Key, candidateKeys));
        for (const k of eventBannerKeys) {
          if (k.key) foundKeys.add(k.key);
        }
        const seriesBannerKeys = await db
          .select({ key: series.bannerS3Key })
          .from(series)
          .where(inArray(series.bannerS3Key, candidateKeys));
        for (const k of seriesBannerKeys) {
          if (k.key) foundKeys.add(k.key);
        }
        const exportKeys = await db
          .select({ key: dataExports.s3Key })
          .from(dataExports)
          .where(inArray(dataExports.s3Key, candidateKeys));
        for (const k of exportKeys) {
          if (k.key) foundKeys.add(k.key);
        }
        const zipKeys = await db
          .select({ key: zipBuilds.s3Key })
          .from(zipBuilds)
          .where(inArray(zipBuilds.s3Key, candidateKeys));
        for (const k of zipKeys) foundKeys.add(k.key);
        const liveMediaIds = new Set(mediaKeys.map((item) => item.id));
        const ghosts = candidateKeys.filter((key: string) =>
          isGhostKey(key, foundKeys, liveMediaIds),
        );
        if (ghosts.length > 0) {
          await deleteFromS3Batch(ghosts);
          totalDeleted += ghosts.length;
          logger.info(
            { deleted: ghosts.length, checked: contents.length },
            "ghost files deleted",
          );
          if (deletedKeys.length < 100) {
            deletedKeys.push(...ghosts.slice(0, 100 - deletedKeys.length));
          }
        }
      }
      totalChecked += contents.length;
      continuationToken = response.NextContinuationToken;
    } while (continuationToken);
    await pruneExpired();
    logger.info(
      {
        checked: totalChecked,
        deleted: totalDeleted,
        completed: !continuationToken,
        nextCursor: continuationToken,
      },
      "ghost file cleanup finished",
    );
    return NextResponse.json({
      success: true,
      checked: totalChecked,
      deleted: totalDeleted,
      sampleDeletedKeys: deletedKeys,
      completed: !continuationToken,
      nextCursor: continuationToken,
    });
  } catch (error) {
    logger.error(
      { cursor, force, error: serializeError(error) },
      "ghost file cleanup failed",
    );
    return NextResponse.json(
      { success: false, error: String(error) },
      { status: 500 },
    );
  } finally {
    await lease.release();
  }
}
