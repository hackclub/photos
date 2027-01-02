const MB = 1024 * 1024;
export const MAX_IMAGE_BYTES = 50 * MB;
const MAX_VIDEO_BYTES = 5 * 1024 * MB;
const MAX_BANNER_BYTES = 10 * MB;
export const MAX_IMAGE_PIXELS = 64_000_000;

const BANNER_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const IMAGE_TYPES = [...BANNER_TYPES, "image/avif", "image/tiff"];
const VIDEO_TYPES = [
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "video/x-msvideo",
  "video/x-matroska",
];

export const UNSUPPORTED_IMAGE =
  "Unsupported image format. Convert the file to JPEG before uploading.";

type FileInfo = { type: string; size: number; name?: string };

const mimeOf = (type: string) => type.split(";")[0].trim().toLowerCase();

export const isSupportedImage = (type: string) =>
  IMAGE_TYPES.includes(mimeOf(type));

export const isHeic = ({ type, name }: Pick<FileInfo, "type" | "name">) =>
  /^image\/hei[cf](-sequence)?$/.test(mimeOf(type)) ||
  /\.hei[cf]$/i.test(name?.trim() ?? "");

/** HEIC by what's in the file, whatever it's called. */
export function isHeicData(data: Uint8Array) {
  const brand = (at: number) =>
    String.fromCharCode(...data.subarray(at, at + 4));
  if (data.length < 12 || brand(4) !== "ftyp") return false;
  const size = new DataView(data.buffer, data.byteOffset).getUint32(0);
  const end = Math.min(data.length, Math.max(size, 16), 4096);
  // The major brand, then the compatible ones. Between them is a version.
  for (let at = 8; at + 4 <= end; at += at === 8 ? 8 : 4) {
    if (/^he[iv][cx]$/.test(brand(at))) return true;
  }
  return false;
}

/** What's wrong with the file, or null. */
export function mediaFileProblem(file: FileInfo) {
  if (isHeic(file)) return UNSUPPORTED_IMAGE;
  const isImage = isSupportedImage(file.type);
  if (!isImage && !VIDEO_TYPES.includes(mimeOf(file.type))) {
    return "Invalid file type. Only images and videos are allowed.";
  }
  if (isImage && file.size > MAX_IMAGE_BYTES)
    return "Image too large (max 50MB)";
  if (!isImage && file.size > MAX_VIDEO_BYTES)
    return "Video too large (max 5GB)";
  return null;
}

export function bannerFileProblem(file: FileInfo) {
  if (!BANNER_TYPES.includes(file.type)) {
    return "Invalid file type. Only JPEG, PNG, WebP, and GIF are allowed for banners.";
  }
  return file.size > MAX_BANNER_BYTES ? "File too large (max 10MB)" : null;
}
