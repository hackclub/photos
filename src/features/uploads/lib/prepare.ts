import { createLimiter } from "@/lib/concurrency";
import { detectImageFormat, IMAGE_HEADER_BYTES } from "@/lib/image-format";
import { isHeic } from "@/lib/media-files";
import { BrokenImageError } from "./broken-image";
import { decodeHeic } from "./heic";
import { videoStill } from "./video";

const TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  tif: "image/tiff",
  tiff: "image/tiff",
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  avi: "video/x-msvideo",
  mkv: "video/x-matroska",
};
const METADATA_MS = 5000;

/** What goes up, which isn't always the file you picked. */
export type Prepared = {
  file: File;
  exif: Record<string, unknown> | null;
  poster: Blob | null;
};

const withType = (file: File, type: string, name = file.name) =>
  new File([file], name, { type, lastModified: file.lastModified });
const renamed = (name: string, extension: string) =>
  `${name.trim().replace(/\.[^.]+$/, "") || "photo"}.${extension}`;

/** Some browsers don't say what a file is. Its name does. */
export function typed(file: File) {
  if (file.type && file.type !== "application/octet-stream") return file;
  const extension = file.name.trim().split(".").pop()?.toLowerCase() ?? "";
  const type = TYPES[extension];
  return type ? withType(file, type) : file;
}

/** A converted HEIC has lost all of this, so it's read from the original. */
async function readExif(file: File): Promise<Prepared["exif"]> {
  try {
    const { default: exifr } = await import("exifr");
    const exif = await Promise.race([
      exifr.parse(file, { gps: true, mergeOutput: true }),
      new Promise<null>((resolve) =>
        setTimeout(() => resolve(null), METADATA_MS),
      ),
    ]);
    if (!exif) return null;
    const date = exif.DateTimeOriginal ?? exif.CreateDate ?? exif.ModifyDate;
    return {
      ...exif,
      make: exif.Make,
      model: exif.Model,
      lensModel: exif.LensModel,
      focalLength: exif.FocalLength,
      fNumber: exif.FNumber,
      iso: exif.ISO,
      exposureTime: exif.ExposureTime,
      flash: exif.Flash === undefined ? undefined : exif.Flash > 0,
      dateTimeOriginal: date,
      gpsLatitude: exif.latitude,
      gpsLongitude: exif.longitude,
    };
  } catch {
    return null;
  }
}

/** Decoding one takes hundreds of megabytes, so never two at once. */
const oneAtATime = createLimiter("heic", 1);

async function prepareImage(
  original: File,
  signal: AbortSignal,
  onConvert: () => void,
): Promise<Prepared> {
  const header = await original.slice(0, IMAGE_HEADER_BYTES).arrayBuffer();
  const format = detectImageFormat(new Uint8Array(header));
  if (format === "heif") {
    onConvert();
    const [exif, { blob, width, height }] = await Promise.all([
      readExif(original),
      oneAtATime(() => decodeHeic(original, signal)),
    ]);
    const name = renamed(original.name, "jpg");
    return {
      file: new File([blob], name, {
        type: "image/jpeg",
        lastModified: original.lastModified,
      }),
      // The pixels are the right way up by now.
      exif: { ...exif, width, height, orientation: 1, Orientation: 1 },
      poster: null,
    };
  }
  if (!format && isHeic(original)) {
    throw new BrokenImageError("This isn't a HEIC we can read.");
  }
  const type = format ? `image/${format}` : original.type;
  const honest = type === original.type && !isHeic(original);
  const extension = format === "jpeg" ? "jpg" : (format ?? "");
  return {
    file: honest
      ? original
      : withType(original, type, renamed(original.name, extension)),
    // The server reads it from the file itself.
    exif: null,
    poster: null,
  };
}

async function prepareVideo(
  file: File,
  signal: AbortSignal,
): Promise<Prepared> {
  const src = URL.createObjectURL(file);
  try {
    const still = await videoStill(src, signal);
    return {
      file,
      exif: still && { width: still.width, height: still.height },
      poster: still?.blob ?? null,
    };
  } catch {
    // Not every browser plays every video. It still goes up.
    signal.throwIfAborted();
    return { file, exif: null, poster: null };
  } finally {
    URL.revokeObjectURL(src);
  }
}

export const prepare = (
  file: File,
  signal: AbortSignal,
  onConvert: () => void,
) =>
  file.type.startsWith("video/")
    ? prepareVideo(file, signal)
    : prepareImage(file, signal, onConvert);
