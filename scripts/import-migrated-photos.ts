/**
 * One-off import of photos/videos from outside Hack Club Photos into an
 * existing album, owned by a migration account.
 *
 *   bun scripts/import-migrated-photos.ts --dir <folder> --event "<album name>" \
 *     --user "<account name>" [--window 5] [--write] [--limit N]
 *   bun scripts/import-migrated-photos.ts --rollback <manifest.json> --write
 *
 * Dry run by default. Needs DATABASE_URL and the S3_* variables. It follows the
 * normal upload rules: thumbnails/blur previews through the shared image
 * pipeline, HEIC/DNG converted to JPEG, videos made web-playable, metadata run
 * through the same quality policy. It never posts to Slack.
 *
 * Dates: every file is known to belong to the album's week. An EXIF/filename
 * date inside the window is kept; anything else (no date, wrong camera clock,
 * 1970...) is replaced, preserving the order of files from the same camera.
 */
import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, extname, join } from "node:path";
import { HeadObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { eq, ilike, or, sql } from "drizzle-orm";
import { db } from "../src/server/db";
import {
  auditLogs,
  eventParticipants,
  events,
  media,
  users,
} from "../src/server/db/schema";
import {
  derivativeKey,
  ensureDerivative,
  processImage,
} from "../src/server/media/derivatives";
import { extractExifData } from "../src/server/media/exif";
import { cleanString, stripJsonUnsafe } from "../src/lib/json-safe";
import { assessMetadataQuality } from "../src/lib/metadata-quality";
import { deleteFromS3, S3_BUCKET_NAME, s3Client } from "../src/server/media/storage";
import {
  isUnsupportedImageBuffer,
  MAX_IMAGE_SIZE,
  validateMediaFile,
} from "../src/server/media/validation";
import { extractVideoMetadataFromS3Key } from "../src/server/media/video-metadata";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const WRITE = flag("write");
const WINDOW_DAYS = Number(opt("window") ?? 5);
const DAY = 86_400_000;
const WORK = opt("work") ?? join(process.cwd(), ".import-work");
const IMAGE_EXT = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".gif",
  ".tif",
  ".tiff",
]);
const CONVERT_EXT = new Set([".heic", ".heif", ".dng"]);
const VIDEO_EXT = new Set([".mp4", ".mov", ".m4v", ".webm", ".mkv"]);

function run(cmd: string, cmdArgs: string[]) {
  const r = spawnSync(cmd, cmdArgs, { encoding: "utf8", maxBuffer: 1 << 28 });
  if (r.status !== 0) {
    throw new Error(`${cmd} failed: ${(r.stderr || r.stdout).slice(0, 300)}`);
  }
  return r.stdout;
}

// ---------------------------------------------------------------- rollback --
if (opt("rollback")) {
  const manifest = JSON.parse(
    readFileSync(opt("rollback") as string, "utf8"),
  ) as {
    ids: string[];
    keys: string[];
  };
  console.log(
    `Rollback: ${manifest.ids.length} rows, ${manifest.keys.length} objects`,
  );
  if (!WRITE) {
    console.log("Dry run. Pass --write to delete.");
    process.exit(0);
  }
  for (const key of manifest.keys) await deleteFromS3(key).catch(() => {});
  for (const id of manifest.ids) await db.delete(media).where(eq(media.id, id));
  console.log("Rolled back.");
  process.exit(0);
}

// ------------------------------------------------------------------ lookup --
const dir = opt("dir");
const eventName = opt("event");
const userName = opt("user");
if (!dir || !eventName || !userName) {
  console.error(
    'Usage: --dir <folder> --event "<album>" --user "<account>" [--write]',
  );
  process.exit(1);
}

const matchedUsers = await db
  .select({ id: users.id, handle: users.handle, name: users.preferredName })
  .from(users)
  .where(
    or(
      ilike(users.preferredName, `%${userName}%`),
      ilike(users.handle, `%${userName}%`),
    ),
  );
if (matchedUsers.length !== 1) {
  console.error(
    `Expected exactly one user matching "${userName}", found:`,
    matchedUsers,
  );
  process.exit(1);
}
const owner = matchedUsers[0];
const matchedEvents = await db
  .select()
  .from(events)
  .where(ilike(events.name, `%${eventName}%`));
if (matchedEvents.length !== 1) {
  console.error(
    `Expected exactly one album matching "${eventName}", found:`,
    matchedEvents.map((e) => `${e.name} (${e.slug})`),
  );
  process.exit(1);
}
const event = matchedEvents[0];
if (!event.eventDate) {
  console.error("The album has no date to anchor the import on.");
  process.exit(1);
}
const eventDate = event.eventDate;
const windowStart = eventDate.getTime() - WINDOW_DAYS * DAY;
const windowEnd = eventDate.getTime() + (WINDOW_DAYS + 1) * DAY;
console.log(`Account : ${owner.name} (@${owner.handle}) ${owner.id}`);
console.log(
  `Album   : ${event.name} (${event.slug}) ${eventDate.toISOString().slice(0, 10)}`,
);
console.log(
  `Window  : ${new Date(windowStart).toISOString().slice(0, 10)} .. ${new Date(windowEnd - DAY).toISOString().slice(0, 10)}`,
);
const [existingCount] = await db.execute(
  sql`select count(*)::int as n from media where event_id = ${event.id}`,
);
const [alreadyMember] = await db.execute(
  sql`select 1 as m from event_participants where event_id = ${event.id} and user_id = ${owner.id}`,
);
console.log(
  `In album: ${existingCount.n} photos/videos already, account is ${alreadyMember ? "already" : "not yet"} a participant`,
);
console.log(`Mode    : ${WRITE ? "WRITE" : "dry run"}`);

// ------------------------------------------------------------------- files --
type Item = {
  path: string;
  name: string;
  kind: "image" | "video";
  convert: boolean;
  exifDate: Date | null;
  fileNameDate: Date | null;
  camera: string;
  seq: number;
};

function parseDate(value: unknown): Date | null {
  if (typeof value !== "string") return null;
  const m = value.match(/^(\d{4})[:-](\d\d)[:-](\d\d)[ T](\d\d):(\d\d):(\d\d)/);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]));
  return Number.isNaN(d.getTime()) || +m[1] < 1990 ? null : d;
}

function fileNameDate(name: string): Date | null {
  const m = name.match(/(20\d\d)(\d\d)(\d\d)[_-]?(\d\d)(\d\d)(\d\d)/);
  if (!m) return null;
  return parseDate(`${m[1]}:${m[2]}:${m[3]} ${m[4]}:${m[5]}:${m[6]}`);
}

const names = readdirSync(dir)
  .filter((n) => !n.startsWith(".") && statSync(join(dir, n)).isFile())
  .sort();
const exifRows = new Map<string, Record<string, string>>();
{
  const out = run("exiftool", [
    "-json",
    "-DateTimeOriginal",
    "-CreateDate",
    "-MediaCreateDate",
    "-Model",
    "-Make",
    dir,
  ]);
  for (const row of JSON.parse(out) as Record<string, string>[]) {
    exifRows.set(basename(row.SourceFile), row);
  }
}

const items: Item[] = [];
for (const [index, name] of names.entries()) {
  const ext = extname(name).toLowerCase();
  const isVideo = VIDEO_EXT.has(ext);
  if (!isVideo && !IMAGE_EXT.has(ext) && !CONVERT_EXT.has(ext)) {
    console.log(`  skip (unsupported type): ${name}`);
    continue;
  }
  const row = exifRows.get(name) ?? {};
  const raw =
    [row.DateTimeOriginal, row.CreateDate, row.MediaCreateDate]
      .map(parseDate)
      .find(Boolean) ?? null;
  const seq = Number(name.match(/(\d{3,})/)?.[1] ?? index);
  items.push({
    path: join(dir, name),
    name,
    kind: isVideo ? "video" : "image",
    convert: CONVERT_EXT.has(ext),
    // Video containers store UTC; a camera-written filename is local time like
    // photo EXIF, so prefer it for videos.
    exifDate: isVideo && fileNameDate(name) ? fileNameDate(name) : raw,
    fileNameDate: fileNameDate(name),
    camera:
      `${row.Make ?? ""} ${row.Model ?? ""}`.trim() ||
      name.replace(/[\d_.()\s-]+.*$/, ""),
    seq,
  });
}

const inWindow = (d: Date | null) => !!d && +d >= windowStart && +d < windowEnd;

// Wrong-clock groups: files from the same camera keep their relative order and
// spacing, shifted so the group's middle lands on the album date.
const byCamera = new Map<string, Item[]>();
for (const it of items) {
  const trusted = inWindow(it.exifDate) || inWindow(it.fileNameDate);
  if (trusted) continue;
  const list = byCamera.get(it.camera) ?? [];
  list.push(it);
  byCamera.set(it.camera, list);
}
const decided = new Map<Item, { date: Date; source: string }>();
for (const it of items) {
  if (inWindow(it.exifDate))
    decided.set(it, { date: it.exifDate as Date, source: "exif" });
  else if (inWindow(it.fileNameDate))
    decided.set(it, { date: it.fileNameDate as Date, source: "filename" });
}
for (const [, group] of byCamera) {
  const dated = group.filter((it) => it.exifDate);
  if (dated.length >= 2) {
    const times = dated
      .map((it) => +(it.exifDate as Date))
      .sort((a, b) => a - b);
    const middle = times[Math.floor(times.length / 2)];
    const spread = times[times.length - 1] - times[0];
    // Only trust the spacing when the whole group fits the window.
    const fits = spread < (windowEnd - windowStart) * 0.8;
    for (const it of group) {
      const base = it.exifDate ? +it.exifDate - middle : 0;
      const shifted =
        fits && it.exifDate
          ? eventDate.getTime() + 12 * 3_600_000 + base
          : eventDate.getTime() + 12 * 3_600_000;
      decided.set(it, {
        date: new Date(shifted),
        source: fits ? "camera-clock-shift" : "album-date",
      });
    }
  } else {
    group.sort((a, b) => a.seq - b.seq);
    group.forEach((it, i) => {
      decided.set(it, {
        date: new Date(eventDate.getTime() + 12 * 3_600_000 + i * 60_000),
        source: "album-date",
      });
    });
  }
}

const tally: Record<string, number> = {};
for (const it of items) {
  const d = decided.get(it);
  tally[d?.source ?? "?"] = (tally[d?.source ?? "?"] ?? 0) + 1;
}
const kinds = {
  image: items.filter((i) => i.kind === "image").length,
  video: items.filter((i) => i.kind === "video").length,
};
console.log(
  `Files   : ${items.length} (${kinds.image} images, ${kinds.video} videos, ${items.filter((i) => i.convert).length} to convert)`,
);
console.log("Dates   :", tally);
if (!WRITE) {
  console.log("\nDry run complete. Re-run with --write to import.");
  process.exit(0);
}

// ------------------------------------------------------------------ import --
// Join the album the way the website does (participant row + audit entry), so
// the account is a normal member of it.
if (!alreadyMember) {
  await db
    .insert(eventParticipants)
    .values({ eventId: event.id, userId: owner.id });
  await db.insert(auditLogs).values({
    userId: owner.id,
    action: "join",
    resourceType: "event",
    resourceId: event.id,
    ipAddress: "import-script",
    userAgent: "import-migrated-photos",
  });
  console.log("Joined the album.");
}
mkdirSync(WORK, { recursive: true });
const limit = opt("limit") ? Number(opt("limit")) : items.length;
const manifestPath = join(WORK, `manifest-${Date.now()}.json`);
const manifest = { ids: [] as string[], keys: [] as string[] };
const save = () =>
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 1));
const sha = (file: string) =>
  createHash("sha256").update(readFileSync(file)).digest("hex");

const expectedSizes = new Map<string, number>();
async function put(
  key: string,
  file: string,
  contentType: string,
  keys: string[],
) {
  // Same parameters the browser's presigned upload uses: content type only.
  // A dropped connection restarts the whole object, with a fresh stream.
  const size = statSync(file).size;
  for (let attempt = 1; ; attempt++) {
    try {
      await s3Client.send(
        new PutObjectCommand({
          Bucket: S3_BUCKET_NAME,
          Key: key,
          Body: createReadStream(file),
          ContentLength: size,
          ContentType: contentType,
        }),
      );
      break;
    } catch (error) {
      if (attempt >= 4) throw error;
      console.warn(`  retrying upload of ${key} (attempt ${attempt + 1})`);
      await sleep(2000 * attempt);
    }
  }
  keys.push(key);
  expectedSizes.set(key, size);
}

function toJpeg(it: Item): string {
  const out = join(WORK, `${it.name}.jpg`);
  if (existsSync(out)) return out;
  const ext = extname(it.name).toLowerCase();
  if (ext === ".dng") {
    // Raw: let the system's raw engine develop it, at maximum JPEG quality.
    run("sips", [
      "-s",
      "format",
      "jpeg",
      "-s",
      "formatOptions",
      "100",
      it.path,
      "--out",
      out,
    ]);
  } else {
    // HEIC: full-quality JPEG, full chroma, ICC profile (Display P3) and EXIF kept.
    run("magick", [
      it.path,
      "-auto-orient",
      "-quality",
      "95",
      "-sampling-factor",
      "4:4:4",
      out,
    ]);
  }
  return out;
}

/** Panoramas and stitched mosaics beyond the pipeline's pixel limit. */
const MAX_PIXELS = 60_000_000;
function limitPixels(
  file: string,
  name: string,
): { file: string; downscaled: boolean } {
  const [w, h] = run("magick", ["identify", "-format", "%w %h", `${file}[0]`])
    .trim()
    .split(" ")
    .map(Number);
  if (w * h <= MAX_PIXELS) return { file, downscaled: false };
  const out = join(WORK, `${name}.scaled.jpg`);
  if (!existsSync(out)) {
    run("magick", [
      file,
      "-auto-orient",
      "-resize",
      `${MAX_PIXELS}@>`,
      "-quality",
      "92",
      out,
    ]);
  }
  return { file: out, downscaled: true };
}

/** The uploader rejects images over MAX_IMAGE_SIZE; re-encode like a person would. */
function fitSize(
  file: string,
  name: string,
): { file: string; reencoded: boolean } {
  if (statSync(file).size <= MAX_IMAGE_SIZE) return { file, reencoded: false };
  for (const quality of [95, 90, 85, 80]) {
    const out = join(WORK, `${name}.q${quality}.jpg`);
    if (!existsSync(out))
      run("magick", [file, "-auto-orient", "-quality", String(quality), out]);
    if (statSync(out).size <= MAX_IMAGE_SIZE)
      return { file: out, reencoded: true };
  }
  throw new Error("Image cannot be brought under the size limit");
}

function probe(file: string) {
  const out = JSON.parse(
    run("ffprobe", [
      "-v",
      "error",
      "-print_format",
      "json",
      "-show_streams",
      "-show_format",
      file,
    ]),
  );
  const v = out.streams.find(
    (s: { codec_type: string }) => s.codec_type === "video",
  );
  const rotation = Math.abs(
    Number(
      v?.side_data_list?.find(
        (d: { rotation?: number }) => d.rotation !== undefined,
      )?.rotation ?? 0,
    ),
  );
  const swap = rotation === 90 || rotation === 270;
  return {
    codec: v?.codec_name as string,
    width: (swap ? v?.height : v?.width) as number,
    height: (swap ? v?.width : v?.height) as number,
    duration: Number(out.format.duration ?? 0),
  };
}

function streamOf(file: string, type: "video" | "audio") {
  const out = JSON.parse(
    run("ffprobe", [
      "-v",
      "error",
      "-select_streams",
      type === "video" ? "v:0" : "a:0",
      "-show_entries",
      "stream=codec_name,pix_fmt,color_transfer,color_range",
      "-print_format",
      "json",
      file,
    ]),
  );
  return (out.streams?.[0] ?? null) as null | {
    codec_name: string;
    pix_fmt?: string;
    color_transfer?: string;
    color_range?: string;
  };
}

/**
 * Makes a video playable in every browser without losing quality:
 *  - already H.264 + AAC (or no audio) in an MP4 -> the original bytes, untouched
 *  - H.264 in another container -> remuxed to MP4, no re-encode
 *  - HEVC / anything else -> H.264 High, CRF 18, even dimensions, correct range
 *  - HDR (HLG/PQ, 10-bit) -> SDR BT.709, since browsers cannot show HDR H.264
 *  - uncompressed/odd audio (PCM...) -> AAC 192k
 */
function toWebVideo(it: Item) {
  const out = join(WORK, `${it.name}.mp4`);
  const info = probe(it.path);
  const video = streamOf(it.path, "video");
  const audio = streamOf(it.path, "audio");
  const aacOrNone = !audio || audio.codec_name === "aac";
  const isMp4 = extname(it.name).toLowerCase() === ".mp4";
  if (info.codec === "h264" && isMp4 && aacOrNone)
    return { file: it.path, info };
  if (!existsSync(out)) {
    const hdr =
      ["arib-std-b67", "smpte2084"].includes(video?.color_transfer ?? "") ||
      (video?.pix_fmt ?? "").includes("10");
    const evenSize = "scale=trunc(iw/2)*2:trunc(ih/2)*2";
    const range =
      video?.color_range === "pc"
        ? "scale=in_range=full:out_range=limited,"
        : "";
    const filter = hdr
      ? `${evenSize},colorspace=all=bt709:iall=bt2020:format=yuv420p`
      : `${evenSize},${range}format=yuv420p`;
    const copyVideo = info.codec === "h264" && !hdr;
    run("ffmpeg", [
      "-y",
      "-v",
      "error",
      "-i",
      it.path,
      ...(copyVideo
        ? ["-c:v", "copy"]
        : [
            "-vf",
            filter,
            "-c:v",
            "libx264",
            "-profile:v",
            "high",
            "-preset",
            "medium",
            "-crf",
            "18",
            "-colorspace",
            "bt709",
            "-color_trc",
            "bt709",
            "-color_primaries",
            "bt709",
            "-color_range",
            "tv",
          ]),
      ...(audio
        ? audio.codec_name === "aac"
          ? ["-c:a", "copy"]
          : ["-c:a", "aac", "-b:a", "192k"]
        : ["-an"]),
      "-movflags",
      "+faststart",
      out,
    ]);
  }
  return { file: out, info: probe(out) };
}

let done = 0;
let skipped = 0;
let failed = 0;
const queue = items.slice(0, limit);
async function importOneInner(it: Item, keys: string[]) {
  const decision = decided.get(it) as { date: Date; source: string };
  let downscaled = false;
  let source: { file: string; info: ReturnType<typeof probe> | null };
  if (it.kind === "video") {
    source = toWebVideo(it);
  } else {
    const pixels = limitPixels(it.convert ? toJpeg(it) : it.path, it.name);
    const fitted = fitSize(pixels.file, it.name);
    downscaled = pixels.downscaled || fitted.reencoded;
    source = { file: fitted.file, info: null };
  }
  const hash = sha(source.file);
  const existing = await db.execute(
    sql`select 1 from ${media} where event_id = ${event.id} and metadata->>'importHash' = ${hash} limit 1`,
  );
  if (existing.length > 0) {
    skipped++;
    return;
  }
  const mediaId = randomUUID();
  const outExt =
    it.kind === "video"
      ? ".mp4"
      : it.convert || downscaled
        ? ".jpg"
        : extname(it.name).toLowerCase();
  const mimeType =
    it.kind === "video"
      ? "video/mp4"
      : outExt === ".png"
        ? "image/png"
        : outExt === ".webp"
          ? "image/webp"
          : outExt === ".gif"
            ? "image/gif"
            : outExt.startsWith(".tif")
              ? "image/tiff"
              : "image/jpeg";
  const s3Key = `media/${mediaId}/original${outExt}`;
  const fileSize = statSync(source.file).size;
  const filename = cleanString(
    it.convert || downscaled || it.kind === "video"
      ? `${basename(it.name, extname(it.name))}${outExt}`
      : it.name,
  );

  // Exactly the checks the real uploader applies to a file before accepting it.
  const validation = validateMediaFile({
    type: mimeType,
    size: fileSize,
    name: filename,
  });
  if (!validation.valid)
    throw new Error(`Rejected by upload rules: ${validation.error}`);
  if (
    it.kind === "image" &&
    isUnsupportedImageBuffer(readFileSync(source.file).subarray(0, 4096))
  ) {
    throw new Error("Rejected: unsupported image format after conversion");
  }

  let thumbnailS3Key: string | null = null;
  let exif: Record<string, unknown> | null = null;
  let width: number | null = null;
  let height: number | null = null;
  let duration: number | null = null;
  const metadata: Record<string, unknown> = {};

  await put(s3Key, source.file, mimeType, keys);
  if (it.kind === "image") {
    const buffer = readFileSync(source.file);
    // Registered before the call so a half-finished item can still be cleaned up.
    keys.push(
      derivativeKey(mediaId, "none", "t"),
      derivativeKey(mediaId, "none", "s"),
    );
    const processed = await processImage({ mediaId, buffer, mimeType });
    thumbnailS3Key = processed.thumbKey;
    exif = processed.exif
      ? { ...processed.exif }
      : await extractExifData(buffer, mimeType);
    width = processed.width;
    height = processed.height;
    if (processed.color) metadata.color = processed.color;
    metadata.blurDataURL = processed.blurDataURL;
  } else {
    const info = source.info as NonNullable<typeof source.info>;
    width = info.width;
    height = info.height;
    duration = info.duration;
    const poster = join(WORK, `${it.name}.poster.jpg`);
    run("ffmpeg", [
      "-y",
      "-v",
      "error",
      "-ss",
      String(Math.min(1, info.duration / 2)),
      "-i",
      source.file,
      "-frames:v",
      "1",
      "-vf",
      "scale='min(720,iw)':-2",
      "-q:v",
      "4",
      poster,
    ]);
    thumbnailS3Key = `media/${mediaId}/thumbnail.jpg`;
    await put(thumbnailS3Key, poster, "image/jpeg", keys);
    // The real pipeline reads container metadata from storage after the upload
    // (enrichVideoMetadata) and stores it in exif_data. Do the same.
    const detail = await extractVideoMetadataFromS3Key(s3Key).catch(() => null);
    exif = detail
      ? {
          width: detail.width ?? width,
          height: detail.height ?? height,
          duration: detail.duration ?? duration,
          make: detail.make,
          model: detail.model,
          codecName: detail.codecName,
          codecLongName: detail.codecLongName,
          pixelFormat: detail.pixelFormat,
          rotation: detail.rotation,
          frameRate: detail.frameRate,
          formatName: detail.formatName,
          formatLongName: detail.formatLongName,
          ...(detail.formatTags ? { formatTags: detail.formatTags } : {}),
          ...(detail.streamTags ? { streamTags: detail.streamTags } : {}),
        }
      : { width, height, duration, codecName: "h264" };
    width = (exif.width as number | null | undefined) ?? width;
    height = (exif.height as number | null | undefined) ?? height;
    duration = (exif.duration as number | null | undefined) ?? duration;
  }

  // The policy sees the original EXIF; the date override carries the decision,
  // so the reasoning stays on the row and later repairs cannot undo it.
  // Videos carry their date in the container, which the policy is not shown.
  const needsOverride = decision.source !== "exif" || it.kind === "video";
  const uploadedAt = new Date();
  const quality = assessMetadataQuality({
    exif: (exif ?? {}) as Record<string, unknown>,
    uploadedAt,
    album: event,
    override: {
      ...(needsOverride
        ? { date: { value: decision.date.toISOString() } }
        : {}),
      // Location only matters if the file has coordinates; none of these are
      // trusted to be at the venue unless they are.
    },
  });
  const finalExif = stripJsonUnsafe(exif);
  await db.insert(media).values({
    id: mediaId,
    eventId: event.id,
    uploadedById: owner.id,
    s3Key,
    s3Url: s3Key,
    thumbnailS3Key,
    filename,
    mimeType,
    fileSize,
    exifData: finalExif,
    width,
    height,
    duration,
    latitude: quality.latitude,
    longitude: quality.longitude,
    takenAt: quality.takenAt,
    uploadedAt,
    metadata: stripJsonUnsafe({
      ...metadata,
      placeholderTag: "none",
      metadataQuality: quality.metadataQuality,
      importHash: hash,
      importSource: `migration:${decision.source}`,
      originalFilename: it.name,
      ...(downscaled ? { downscaledFromOriginal: true } : {}),
    }),
  });
  manifest.ids.push(mediaId);
  manifest.keys.push(...keys);
  if (it.kind === "image") {
    // The real uploader builds the 2048px display copy straight after saving.
    const display = derivativeKey(mediaId, "none", "d");
    manifest.keys.push(display);
    await ensureDerivative({
      mediaId,
      sourceKey: s3Key,
      tag: "none",
      kind: "d",
    }).catch((e) =>
      console.error(`  note: display copy failed for ${it.name}: ${e}`),
    );
  }
  await db
    .insert(auditLogs)
    .values({
      userId: owner.id,
      action: "upload",
      resourceType: "media",
      resourceId: mediaId,
      details: { eventId: event.id, filename, imported: true, from: it.name },
      ipAddress: "import-script",
      userAgent: "import-migrated-photos",
    })
    .catch(() => {});
  done++;
}

async function importOne(it: Item) {
  const keys: string[] = [];
  try {
    await importOneInner(it, keys);
  } catch (error) {
    // Nothing from a failed file may stay in storage.
    for (const key of keys) await deleteFromS3(key).catch(() => {});
    throw error;
  }
}

const CONCURRENCY = 3;
let next = 0;
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    while (next < queue.length) {
      const it = queue[next++];
      try {
        await importOne(it);
        console.log(
          `  [${done + skipped + failed}/${queue.length}] ok ${it.name}`,
        );
      } catch (error) {
        failed++;
        console.error(
          `  FAILED ${it.name}: ${error instanceof Error ? error.message : error}`,
        );
      }
      save();
    }
  }),
);
save();
// Verify every object really landed in storage, with the size we sent.
let problems = 0;
for (const key of manifest.keys) {
  try {
    const head = await s3Client.send(
      new HeadObjectCommand({ Bucket: S3_BUCKET_NAME, Key: key }),
    );
    const expected = expectedSizes.get(key);
    if (expected !== undefined && head.ContentLength !== expected) {
      problems++;
      console.error(
        `  SIZE MISMATCH ${key}: ${head.ContentLength} != ${expected}`,
      );
    }
  } catch {
    problems++;
    console.error(`  MISSING in storage: ${key}`);
  }
}
console.log(
  `Storage check: ${manifest.keys.length} objects, ${problems} problems.`,
);
console.log(
  `\nImported ${done}, already present ${skipped}, failed ${failed}.`,
);
console.log(`Manifest (for rollback): ${manifestPath}`);
process.exit(failed ? 1 : 0);
