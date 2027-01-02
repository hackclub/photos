import { and, eq } from "drizzle-orm";
import type { db } from "@/server/db";
import { media } from "@/server/db/schema";
import { fail } from "@/server/errors";
import { logger } from "@/server/logger";
import {
  type BlurredImage,
  blurredExtension,
  renderBlurThumbnail,
} from "./blur";
import { publishBlurred } from "./derivatives";
import { putObject } from "./storage";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type BlurredKeys = {
  blurredS3Key: string;
  blurredThumbnailS3Key: string;
};
type Photo = Pick<
  typeof media.$inferSelect,
  "id" | "s3Key" | "thumbnailS3Key" | "originalS3Key" | "originalThumbnailS3Key"
>;

/** Stores a blurred copy next to the photo. Nothing shows it yet. */
export async function storeBlurredCopy(
  mediaId: string,
  name: string,
  { buffer, mimeType }: BlurredImage,
): Promise<BlurredKeys> {
  const base = `media/${mediaId}/blur-requests/${name}`;
  const blurredS3Key = `${base}.${blurredExtension(mimeType)}`;
  const blurredThumbnailS3Key = `${base}-thumb.jpg`;
  const thumbnail = await renderBlurThumbnail(buffer);
  await Promise.all([
    putObject(blurredS3Key, buffer, mimeType),
    putObject(blurredThumbnailS3Key, thumbnail, "image/jpeg"),
  ]);
  return { blurredS3Key, blurredThumbnailS3Key };
}

/** Makes the blurred copy the photo. The original is kept, but never served. */
export async function applyBlurredCopy(
  tx: Transaction,
  photo: Photo,
  keys: BlurredKeys,
) {
  const updated = await tx
    .update(media)
    .set({
      ...keys,
      s3Key: keys.blurredS3Key,
      thumbnailS3Key: keys.blurredThumbnailS3Key,
      originalS3Key: photo.originalS3Key ?? photo.s3Key,
      originalThumbnailS3Key:
        photo.originalThumbnailS3Key ?? photo.thumbnailS3Key,
      blurStatus: "approved",
    })
    .where(and(eq(media.id, photo.id), eq(media.s3Key, photo.s3Key)))
    .returning({ id: media.id });
  if (!updated.length) {
    fail("The photo changed while this request was open. Try again.");
  }
}

/** The blur already counts, so this may fail: missing sizes are made again. */
export const replaceSizes = (mediaId: string, buffer: Buffer) =>
  publishBlurred(mediaId, buffer).catch((error) =>
    logger.error({ mediaId, error }, "Replacing unblurred sizes failed"),
  );
