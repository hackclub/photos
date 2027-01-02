import mediaInfoFactory from "mediainfo.js";
import { toSafeJson } from "@/lib/json-safe";
import { logger } from "@/server/logger";
import { type ExifData, toIsoDate } from "./exif";
import { withVideoSlot } from "./images";
import { getObject, headObject, readBody } from "./storage";

const TIMEOUT_MS = 45_000;
const CHUNK_BYTES = 8 * 1024 * 1024;

type Track = Record<string, unknown>;
type Source = {
  size: () => number | Promise<number>;
  read: (length: number, offset: number) => Uint8Array | Promise<Uint8Array>;
};

const first = (track: Track, ...names: string[]) =>
  names
    .map((name) => track[name])
    .find((value) => value != null && value !== "");

const firstMatch = (track: Track, pattern: RegExp) =>
  Object.entries(track).find(
    ([name, value]) => pattern.test(name) && value != null && value !== "",
  )?.[1];

const text = (value: unknown) => (value == null ? undefined : String(value));

function number(value: unknown) {
  const parsed = Number.parseFloat(String(value));
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** `+52.5-013.4/`, `52.5° N, 13.4° W` and `52.5, -13.4`. */
export function parseLocation(value: unknown) {
  const raw = text(value)?.trim() ?? "";
  const degrees = /([\d.]+)\s*°\s*([NS])[\s,]*([\d.]+)\s*°\s*([EW])/i.exec(raw);
  const pair = degrees
    ? [
        Number(degrees[1]) * (/s/i.test(degrees[2]) ? -1 : 1),
        Number(degrees[3]) * (/w/i.test(degrees[4]) ? -1 : 1),
      ]
    : (
        /([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)/.exec(raw) ??
        /([+-]?\d+(?:\.\d+)?)\s*[,;]\s*([+-]?\d+(?:\.\d+)?)/.exec(raw)
      )
        ?.slice(1, 3)
        .map(Number);
  if (!pair || Math.abs(pair[0]) > 90 || Math.abs(pair[1]) > 180) return {};
  return { gpsLatitude: pair[0], gpsLongitude: pair[1] };
}

const DATES = ["Recorded_Date", "Encoded_Date", "Tagged_Date"];
const MAKERS = [
  "Encoded_Hardware_CompanyName",
  "Encoded_Hardware_Vendor",
  "Make",
];

function summarize(tracks: Track[]): ExifData | null {
  const general = tracks.find((t) => t["@type"] === "General") ?? tracks[0];
  const video = tracks.find((t) => t["@type"] === "Video") ?? {};
  if (!general || (!video["@type"] && !general.Duration)) return null;
  const extra = { ...(general.extra ?? {}), ...(video.extra ?? {}) } as Track;
  const rotation = first(video, "Rotation", "RotationZ");

  return {
    duration: number(first(general, "Duration") ?? first(video, "Duration")),
    width: number(first(video, "Width", "Sampled_Width", "Stored_Width")),
    height: number(first(video, "Height", "Sampled_Height", "Stored_Height")),
    dateTimeOriginal:
      toIsoDate(first(general, ...DATES)) ??
      toIsoDate(
        firstMatch(
          extra,
          /creation_?date|(recorded|encoded|tagged)_date|^date$/i,
        ),
      ) ??
      toIsoDate(first(video, ...DATES)),
    make: text(
      first(general, ...MAKERS) ??
        firstMatch(extra, /make|manufactur/i) ??
        first(video, ...MAKERS),
    ),
    model: text(
      first(
        general,
        "Encoded_Hardware_Name",
        "Encoded_Hardware_String",
        "Model",
      ) ??
        firstMatch(extra, /^model$/i) ??
        first(video, "Encoded_Hardware_Name", "Model"),
    ),
    ...parseLocation(
      first(general, "Recorded_Location", "Location") ??
        firstMatch(extra, /location|gps|iso6709/i),
    ),
    codecName: text(first(video, "CodecID", "Format")),
    codecLongName: text(first(video, "Format_Info", "Format_Commercial")),
    pixelFormat: text(first(video, "ChromaSubsampling")),
    rotation: number(rotation) ?? rotation,
    frameRate: number(first(video, "FrameRate", "FrameRate_Real")),
    formatName: text(first(general, "Format")),
    formatLongName: text(first(general, "Format_Commercial", "Format_Info")),
    formatTags: toSafeJson(general),
    streamTags: toSafeJson(video),
  };
}

async function analyze(source: Source, signal?: AbortSignal) {
  return withVideoSlot(async () => {
    const mediaInfo = await mediaInfoFactory({
      format: "object",
      full: true,
      chunkSize: CHUNK_BYTES,
    });
    try {
      const result = await mediaInfo.analyzeData(
        source.size,
        async (length, offset) => {
          signal?.throwIfAborted();
          return source.read(length, offset);
        },
      );
      return summarize((result.media?.track ?? []) as unknown as Track[]);
    } finally {
      mediaInfo.close();
    }
  }).catch((error) => {
    logger.error("Reading video metadata failed", error);
    return null;
  });
}

export const readVideoMetadata = (file: Buffer) =>
  analyze({
    size: () => file.length,
    read: (length, offset) => file.subarray(offset, offset + length),
  });

/** Only asks storage for the parts of the file that matter. */
export async function readStoredVideoMetadata(key: string) {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  return analyze(
    {
      size: async () => (await headObject(key, signal))?.size ?? 0,
      read: async (length, offset) => {
        const Range = `bytes=${offset}-${offset + Math.max(length - 1, 0)}`;
        const { Body } = await getObject(key, { Range, signal });
        return readBody(Body, length + 1);
      },
    },
    signal,
  );
}
