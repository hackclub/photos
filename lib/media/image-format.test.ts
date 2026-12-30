import assert from "node:assert/strict";
import { test } from "node:test";
import { detectImageFormat } from "./image-format";

function ftyp(major: string, ...compatible: string[]) {
  const box = Buffer.alloc(16 + compatible.length * 4);
  box.writeUInt32BE(box.length);
  box.write("ftyp", 4);
  box.write(major, 8);
  compatible.forEach((brand, index) => {
    box.write(brand, 16 + index * 4);
  });
  return box;
}

test("recognizes JPEG and PNG bytes without trusting the upload's name or MIME", () => {
  assert.equal(detectImageFormat(Uint8Array.of(0xff, 0xd8, 0xff)), "jpeg");
  assert.equal(
    detectImageFormat(Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10)),
    "png",
  );
  assert.equal(detectImageFormat(Buffer.from("not a photo")), null);
});

test("routes real HEIF to conversion and keeps AVIF and video separate", () => {
  assert.equal(detectImageFormat(ftyp("heic")), "heif");
  assert.equal(detectImageFormat(ftyp("msf1", "hevc")), "heif");
  assert.equal(detectImageFormat(ftyp("mif1", "avif")), "avif");
  assert.equal(detectImageFormat(ftyp("isom", "mp42")), null);
});

test("does not mistake the minor version or bytes beyond the box for a brand", () => {
  const box = Buffer.concat([ftyp("isom"), Buffer.from("heic")]);
  box.write("heic", 12);
  assert.equal(detectImageFormat(box), null);
  assert.equal(detectImageFormat(ftyp("heic").subarray(0, 12)), null);
});
