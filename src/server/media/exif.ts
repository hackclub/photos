import exifr from "exifr";
import { toSafeJson } from "@/lib/json-safe";
import { logger } from "@/server/logger";

/** Everything the camera wrote, plus these under names we can count on. */
export type ExifData = {
  [key: string]: unknown;
  make?: string;
  model?: string;
  lensModel?: string;
  focalLength?: number;
  fNumber?: number;
  iso?: number;
  exposureTime?: number;
  flash?: boolean;
  dateTimeOriginal?: string;
  gpsLatitude?: number;
  gpsLongitude?: number;
  width?: number;
  height?: number;
  duration?: number;
  orientation?: number | string;
};

const isEmpty = (value: unknown) => value == null || value === "";

/** Later sources win, but never with an empty value. */
export function mergeExif(...sources: (object | null | undefined)[]) {
  const merged = Object.fromEntries(
    sources.flatMap((source) =>
      Object.entries(source ?? {}).filter(([, value]) => !isEmpty(value)),
    ),
  );
  return Object.keys(merged).length > 0 ? (merged as ExifData) : null;
}

export function toIsoDate(value: unknown) {
  if (isEmpty(value)) return undefined;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

const EXIF_HEADER = Buffer.from("Exif\0\0");

export async function extractExifData(file: Buffer): Promise<ExifData | null> {
  const buffer = file.subarray(0, 6).equals(EXIF_HEADER)
    ? file.subarray(6)
    : file;
  try {
    const exif = await exifr.parse(buffer, {
      gps: true,
      mergeOutput: true,
      xmp: true,
      iptc: true,
    });
    if (!exif) return null;
    const { Thumbnail: _, Screenshot: __, ...rest } = exif;
    return {
      ...(toSafeJson(rest) as Record<string, unknown>),
      make: exif.Make,
      model: exif.Model,
      lensModel: exif.LensModel,
      focalLength: exif.FocalLength,
      fNumber: exif.FNumber,
      iso: exif.ISO,
      exposureTime: exif.ExposureTime,
      flash: exif.Flash === undefined ? undefined : exif.Flash > 0,
      dateTimeOriginal:
        toIsoDate(exif.DateTimeOriginal) ??
        toIsoDate(exif.CreateDate) ??
        toIsoDate(exif.ModifyDate),
      gpsLatitude: exif.latitude,
      gpsLongitude: exif.longitude,
      width: exif.ImageWidth || exif.ExifImageWidth,
      height: exif.ImageHeight || exif.ExifImageHeight,
      orientation: exif.Orientation,
    };
  } catch (error) {
    logger.warn("Reading EXIF data failed", error);
    return null;
  }
}
