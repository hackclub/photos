const HEVC_BRANDS = new Set([
  "heic",
  "heix",
  "hevc",
  "hevx",
  "heim",
  "heis",
  "hevm",
  "hevs",
]);
const HEIF_BRANDS = new Set(["mif1", "msf1"]);
const AVIF_BRANDS = new Set(["avif", "avis"]);

export const IMAGE_HEADER_BYTES = 4096;

function fourCC(bytes: Uint8Array, offset: number) {
  return String.fromCharCode(...bytes.subarray(offset, offset + 4));
}

export function detectImageFormat(bytes: Uint8Array) {
  const startsWith = (...signature: number[]) =>
    signature.every((value, index) => bytes[index] === value);
  if (startsWith(0xff, 0xd8, 0xff)) return "jpeg";
  if (startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "png";
  if (fourCC(bytes, 0) === "RIFF" && fourCC(bytes, 8) === "WEBP") return "webp";
  const gif = String.fromCharCode(...bytes.subarray(0, 6));
  if (gif === "GIF87a" || gif === "GIF89a") return "gif";
  if (
    startsWith(0x49, 0x49, 42, 0) ||
    startsWith(0x4d, 0x4d, 0, 42) ||
    startsWith(0x49, 0x49, 43, 0) ||
    startsWith(0x4d, 0x4d, 0, 43)
  )
    return "tiff";

  if (bytes.length < 16 || fourCC(bytes, 4) !== "ftyp") return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const size = view.getUint32(0);
  const brandOffset = size === 1 ? 16 : 8;
  if (bytes.length < brandOffset + 8) return null;
  const end = size === 1 ? Number(view.getBigUint64(8)) : size || bytes.length;
  if (end < brandOffset + 8) return null;

  const brands = [fourCC(bytes, brandOffset)];
  for (
    let offset = brandOffset + 8;
    offset + 4 <= Math.min(end, bytes.length);
    offset += 4
  ) {
    brands.push(fourCC(bytes, offset));
  }
  if (brands.some((brand) => AVIF_BRANDS.has(brand))) return "avif";
  if (brands.some((brand) => HEVC_BRANDS.has(brand) || HEIF_BRANDS.has(brand)))
    return "heif";
  return null;
}
