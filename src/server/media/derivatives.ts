import { sql } from "drizzle-orm";
import { createLimiter } from "@/lib/concurrency";
import { db } from "@/server/db";
import { media } from "@/server/db/schema";
import { logger } from "@/server/logger";
import { type ExifData, extractExifData } from "./exif";
import { MAX_BUFFERED_BYTES, openImage } from "./images";
import {
  type BlurTag,
  type DerivativeKind,
  derivativeKey,
  derivativeKeys,
} from "./keys";
import {
  deleteObjects,
  getObject,
  headObject,
  putObject,
  readBody,
} from "./storage";

const SPECS: Record<DerivativeKind, { size: number; quality: number }> = {
  s: { size: 320, quality: 68 },
  t: { size: 720, quality: 72 },
  d: { size: 2048, quality: 82 },
};
const KNOWN_FOR_MS = 5 * 60_000;

// Originals are only read once a slot is free, or waiting would fill memory.
const withSlot = createLimiter("derivatives", 3, 64);

const globals = globalThis as {
  photosDerivatives?: {
    flights: Map<string, Promise<string>>;
    known: Map<string, number>;
  };
};
globals.photosDerivatives ??= { flights: new Map(), known: new Map() };
const { flights, known } = globals.photosDerivatives;

function remember(key: string) {
  if (known.size >= 20_000) known.clear();
  known.set(key, Date.now() + KNOWN_FOR_MS);
  return key;
}

/** Saves asking storage about the same thumbnails over and over. */
export const isKnownDerivative = (key: string) =>
  (known.get(key) ?? 0) > Date.now();

export const readImage = async (key: string) =>
  readBody((await getObject(key)).Body, MAX_BUFFERED_BYTES);

async function encode(source: Buffer, kind: DerivativeKind) {
  const { size, quality } = SPECS[kind];
  const attempt = (rotate: boolean) => {
    const image = openImage(source, { failOn: "none" });
    return (rotate ? image.rotate() : image)
      .resize(size, size, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#0b0b0c" })
      .jpeg({ quality, mozjpeg: true, progressive: true })
      .toBuffer();
  };
  // Some files have a broken EXIF orientation.
  return attempt(true).catch(() => attempt(false));
}

type DerivativeRequest = {
  mediaId: string;
  tag: BlurTag;
  kind: DerivativeKind;
  /** What to build it from. A function is only called when it's needed. */
  source: string | Buffer | (() => Promise<string>);
  /** Build it without looking, because storage just said it's gone. */
  missing?: boolean;
  /** Look again, even if it was there a moment ago. */
  recheck?: boolean;
};

async function build(key: string, request: DerivativeRequest) {
  const { mediaId, tag, kind, missing } = request;
  if (!missing && (await headObject(key))) return remember(key);
  // Before taking a slot: building the source needs one too.
  const source =
    typeof request.source === "function"
      ? await request.source()
      : request.source;
  await withSlot(async () => {
    const original =
      typeof source === "string" ? await readImage(source) : source;
    const image = await encode(original, kind);
    await putObject(key, image, "image/jpeg");
    if (kind === "t") await storePlaceholder(mediaId, image, tag);
  });
  return remember(key);
}

/** The storage key of a generated size, which is made first if it has to be. */
export async function ensureDerivative(request: DerivativeRequest) {
  const key = derivativeKey(request.mediaId, request.tag, request.kind);
  if (!request.missing && !request.recheck && isKnownDerivative(key)) {
    return key;
  }
  const inFlight = flights.get(key);
  if (inFlight) return inFlight;
  const flight = build(key, request).finally(() => flights.delete(key));
  flights.set(key, flight);
  return flight;
}

/** All three sizes. The 720px one goes first: the 320px one is made from it. */
export async function ensureDerivatives(
  mediaId: string,
  tag: BlurTag,
  source: string | Buffer,
) {
  const grid = await ensureDerivative({ mediaId, tag, kind: "t", source });
  await Promise.all([
    ensureDerivative({ mediaId, tag, kind: "s", source: grid }),
    ensureDerivative({ mediaId, tag, kind: "d", source }),
  ]);
  return grid;
}

/** A colour and a tiny preview to show until the photo is there. */
async function placeholderOf(image: Buffer) {
  const [pixel, tiny] = await Promise.all([
    openImage(image).resize(1, 1).removeAlpha().raw().toBuffer(),
    openImage(image)
      .resize(10, 10, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 35 })
      .toBuffer(),
  ]);
  return {
    color: `#${pixel.subarray(0, 3).toString("hex")}`,
    blurDataURL: `data:image/jpeg;base64,${tiny.toString("base64")}`,
  };
}

export async function storePlaceholder(
  mediaId: string,
  image: Buffer,
  tag: BlurTag,
) {
  try {
    const patch = { ...(await placeholderOf(image)), placeholderTag: tag };
    await db
      .update(media)
      .set({
        metadata: sql`coalesce(${media.metadata}, '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb`,
      })
      // Its blur state may have changed while this was made.
      .where(
        sql`${media.id} = ${mediaId} and coalesce(${media.blurStatus}::text, 'none') = ${tag}`,
      );
    return true;
  } catch (error) {
    logger.warn({ mediaId, error }, "could not store image placeholder");
    return false;
  }
}

/**
 * Replaces every size of a photo that was just blurred. The unblurred ones go
 * first: a signed URL to one of them has to stop working right away.
 */
export async function publishBlurred(mediaId: string, source: Buffer) {
  const old = derivativeKeys(mediaId, ["none", "pending", "rejected"]);
  for (const key of old) known.delete(key);
  await deleteObjects(old);
  await ensureDerivatives(mediaId, "approved", source);
}

export type ProcessedImage = {
  thumbKey: string;
  color: string | null;
  blurDataURL: string | null;
  width: number | null;
  height: number | null;
  exif: ExifData | null;
};

/**
 * Makes the grid sizes of an upload and reads what's in the file. Throws when
 * it can't be decoded, so a broken file never becomes a photo.
 */
export async function processImage(
  mediaId: string,
  buffer: Buffer,
): Promise<ProcessedImage> {
  const grid = await withSlot(() => encode(buffer, "t"));
  const small = await withSlot(() => encode(grid, "s"));
  const thumbKey = derivativeKey(mediaId, "none", "t");
  const [placeholder, meta, exif] = await Promise.all([
    placeholderOf(grid).catch(() => ({ color: null, blurDataURL: null })),
    openImage(buffer, { failOn: "none" }).metadata(),
    extractExifData(buffer),
    putObject(thumbKey, grid, "image/jpeg"),
    putObject(derivativeKey(mediaId, "none", "s"), small, "image/jpeg"),
  ]);
  const sideways = (meta.orientation ?? 1) >= 5;
  return {
    thumbKey,
    ...placeholder,
    width: (sideways ? meta.height : meta.width) ?? null,
    height: (sideways ? meta.width : meta.height) ?? null,
    exif,
  };
}
