/** Pure, deterministic metadata policy. Album context must come from the server. */
const DAY = 86_400_000;
export const MAX_FUTURE_SKEW_MS = 2 * DAY;
export const ALBUM_DATE_MISMATCH_MS = 366 * DAY;
export const DISTANT_LOCATION_KM = 2000;

export type MetadataOverride = {
  date?: "keep-original" | { value: string };
  location?:
    | "keep-original"
    | "exclude"
    | { latitude: number; longitude: number };
};

export interface MetadataQualityInput {
  exif: Record<string, unknown> | null | undefined;
  uploadedAt: Date | string;
  album?: {
    eventDate?: Date | string | null;
    latitude?: number | null;
    longitude?: number | null;
  } | null;
  override?: MetadataOverride;
}

function date(value: unknown): Date | null {
  if (!(typeof value === "string" || value instanceof Date) || value === "") {
    return null;
  }
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

export function dateQualityIssue(
  value: unknown,
  uploadedAt: Date,
): string | null {
  const parsed = date(value);
  if (!parsed)
    return value == null || value === "" ? "missing-date" : "invalid-date";
  const year = parsed.getUTCFullYear();
  if (year < 1900) return "implausible-date";
  if (
    (year === 1970 || year === 2000) &&
    parsed.getUTCMonth() === 0 &&
    parsed.getUTCDate() === 1
  ) {
    return "default-date";
  }
  if (parsed.getTime() > uploadedAt.getTime() + MAX_FUTURE_SKEW_MS)
    return "future-date";
  return null;
}

export function validCoordinates(
  latitude: unknown,
  longitude: unknown,
): boolean {
  return (
    typeof latitude === "number" &&
    typeof longitude === "number" &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180 &&
    !(latitude === 0 && longitude === 0)
  );
}

function distanceKm(a: number, b: number, c: number, d: number) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((c - a) * rad) / 2) ** 2 +
    Math.cos(a * rad) * Math.cos(c * rad) * Math.sin(((d - b) * rad) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}

function jsonValue(value: unknown): unknown {
  if (value === undefined) return null;
  if (value instanceof Date) return date(value)?.toISOString() ?? String(value);
  if (typeof value === "number" && !Number.isFinite(value))
    return String(value);
  return value;
}

export function assessMetadataQuality(input: MetadataQualityInput) {
  const uploadedAt = date(input.uploadedAt);
  if (!uploadedAt) throw new Error("A valid upload timestamp is required");
  const exif = input.exif ?? {};
  const originalDate =
    exif.dateTimeOriginal ?? exif.DateTimeOriginal ?? exif.creationTime;
  const originalLatitude = exif.gpsLatitude ?? exif.latitude;
  const originalLongitude = exif.gpsLongitude ?? exif.longitude;
  const flags: string[] = [];
  const dateIssue = dateQualityIssue(originalDate, uploadedAt);
  if (dateIssue) flags.push(dateIssue);
  const albumDate = date(input.album?.eventDate);
  const saneAlbumDate =
    albumDate && !dateQualityIssue(albumDate, uploadedAt) ? albumDate : null;
  const parsedOriginalDate = date(originalDate);
  if (
    parsedOriginalDate &&
    saneAlbumDate &&
    Math.abs(parsedOriginalDate.getTime() - saneAlbumDate.getTime()) >
      ALBUM_DATE_MISMATCH_MS
  ) {
    flags.push("album-date-mismatch");
  }
  let takenAt =
    !dateIssue && parsedOriginalDate
      ? parsedOriginalDate
      : (saneAlbumDate ?? uploadedAt);
  let dateSource =
    !dateIssue && parsedOriginalDate
      ? "original"
      : saneAlbumDate
        ? "album"
        : "upload";
  const overrideDate = input.override?.date;
  if (overrideDate) {
    const chosen = date(
      overrideDate === "keep-original" ? originalDate : overrideDate.value,
    );
    if (!chosen) throw new Error("The selected capture date is invalid");
    takenAt = chosen;
    dateSource = overrideDate === "keep-original" ? "keep-original" : "manual";
  }

  const coordinatesValid = validCoordinates(
    originalLatitude,
    originalLongitude,
  );
  const hasLocation = originalLatitude != null || originalLongitude != null;
  if (hasLocation && !coordinatesValid) flags.push("invalid-location");
  const distant =
    coordinatesValid &&
    validCoordinates(input.album?.latitude, input.album?.longitude) &&
    distanceKm(
      originalLatitude as number,
      originalLongitude as number,
      input.album!.latitude!,
      input.album!.longitude!,
    ) > DISTANT_LOCATION_KM;
  if (distant) flags.push("distant-location");
  // Distance alone cannot distinguish corrupt GPS from legitimate travel.
  let latitude = coordinatesValid ? (originalLatitude as number) : null;
  let longitude = coordinatesValid ? (originalLongitude as number) : null;
  let locationSource = latitude != null ? "original" : "excluded";
  const overrideLocation = input.override?.location;
  if (overrideLocation && overrideLocation !== "exclude") {
    const lat =
      overrideLocation === "keep-original"
        ? originalLatitude
        : overrideLocation.latitude;
    const lon =
      overrideLocation === "keep-original"
        ? originalLongitude
        : overrideLocation.longitude;
    if (!validCoordinates(lat, lon))
      throw new Error("The selected coordinates are invalid");
    latitude = lat as number;
    longitude = lon as number;
    locationSource =
      overrideLocation === "keep-original" ? "keep-original" : "manual";
  } else if (overrideLocation === "exclude") {
    latitude = longitude = null;
    locationSource = "manual-exclude";
  }
  return {
    takenAt,
    latitude,
    longitude,
    metadataQuality: {
      version: 1,
      original: {
        takenAt: jsonValue(originalDate),
        latitude: jsonValue(originalLatitude),
        longitude: jsonValue(originalLongitude),
      },
      effective: { takenAt: takenAt.toISOString(), latitude, longitude },
      provenance: { date: dateSource, location: locationSource },
      flags,
      needsReview: flags.some(
        (flag) =>
          flag !== "missing-date" &&
          !(flag.includes("location")
            ? input.override?.location
            : input.override?.date),
      ),
      album: {
        eventDate: albumDate?.toISOString() ?? null,
        latitude: input.album?.latitude ?? null,
        longitude: input.album?.longitude ?? null,
      },
      override: input.override ?? null,
    },
  };
}

/** Call only on persisted, server-generated quality metadata, never upload JSON. */
export function persistedMetadataOverride(
  metadata: unknown,
): MetadataOverride | undefined {
  return (
    (metadata as { metadataQuality?: { override?: MetadataOverride } } | null)
      ?.metadataQuality?.override ?? undefined
  );
}
