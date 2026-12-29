import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  layoutZip,
  partSize,
  splitWork,
  type ZipFile,
  zipBytes,
} from "./format";
import { zipNames } from "./names";

/** Files whose bytes can be worked out, so nothing has to be stored. */
const byteAt = (file: ZipFile, at: number) => (at * 7 + file.size) & 255;
async function* read(file: ZipFile, from: number, to: number) {
  for (let at = from; at < to; at += 1000) {
    yield Uint8Array.from({ length: Math.min(1000, to - at) }, (_, i) =>
      byteAt(file, at + i),
    );
  }
}

async function make(files: ZipFile[], cuts: number[]) {
  const layout = layoutZip(files);
  const out = Buffer.alloc(layout.total);
  const crcs: Record<number, number> = {};
  const edges = [0, ...cuts, layout.total];
  const pieces = edges.slice(1).map((to, i) => ({ from: edges[i], to }));
  // Backwards, but the last piece goes last.
  const last = pieces.pop();
  for (const piece of [...pieces.reverse(), last]) {
    if (!piece) continue;
    let at = piece.from;
    for await (const chunk of zipBytes(
      layout,
      piece.from,
      piece.to,
      read,
      crcs,
    )) {
      out.set(chunk, at);
      at += chunk.byteLength;
    }
    assert.equal(at, piece.to);
  }
  return { out, layout };
}

test("a zip is the same wherever you cut it, and unzip can open it", async () => {
  const date = Date.UTC(2025, 9, 31, 18, 30);
  const files = [5000, 0, 1, 12_345, 999].map((size, i) => ({
    path: `photos/${i} é.jpg`,
    size,
    date,
  }));
  const { out: whole, layout } = await make(files, []);
  for (let cut = 1; cut < layout.listStart; cut += 37) {
    const { out } = await make(files, [cut]);
    assert.ok(out.equals(whole), `cut at ${cut}`);
  }
  const folder = mkdtempSync(join(tmpdir(), "zip-"));
  try {
    writeFileSync(join(folder, "a.zip"), whole);
    execFileSync("unzip", ["-tq", join(folder, "a.zip")]);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

test("the pieces cover the zip once, and only the last has the list", () => {
  const files = Array.from({ length: 900 }, (_, i) => ({
    path: `${i}`,
    size: 9_000_000 + i,
    date: 0,
  }));
  const layout = layoutZip(files);
  const size = partSize(layout.total);
  const pieces = splitWork(layout, size);
  assert.equal(pieces[0].from, 0);
  assert.equal(pieces.at(-1)?.to, Math.ceil(layout.total / size));
  pieces.slice(1).forEach((piece, i) => {
    assert.equal(piece.from, pieces[i].to);
    assert.ok(pieces[i].to * size <= layout.listStart);
  });
  assert.ok(Math.ceil(2 ** 40 / partSize(2 ** 40)) <= 10_000);
});

test("files with the same name don't overwrite each other", () => {
  const file = (id: string, filename: string) => ({
    id,
    filename,
    mimeType: "image/jpeg",
  });
  const names = zipNames([
    file("1", "IMG_1.jpg"),
    file("2", "img_1.JPG"),
    file("3", "../IMG_2.jpg"),
    file("4", "noext"),
    file("5", "noext"),
  ]);
  const all = [...names.values()].map((name) => name.toLowerCase());
  assert.equal(new Set(all).size, 5);
  assert.ok(all.every((name) => name.split("/").length === 2));
  assert.equal(names.get("1"), "photos/IMG_1 1.jpg");
});
