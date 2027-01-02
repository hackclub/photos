import { crc32 } from "node:zlib";

/**
 * The zip format, worked out so that you know where every byte goes before
 * reading a single file. That's what lets many servers each make their own
 * piece of the same zip. Photos and videos are already compressed, so they go in
 * as they are.
 */
export type ZipFile = { path: string; size: number; date: number };

type Entry<T> = {
  file: T;
  name: Buffer;
  big: boolean;
  start: number;
  dataStart: number;
  dataEnd: number;
  end: number;
};
export type Layout<T> = {
  entries: Entry<T>[];
  /** Where the list of files at the end starts. */
  listStart: number;
  total: number;
};

const LIMIT = 0xffffffff;
const HEADER = 30;
const LIST_ENTRY = 46;
/** Files over 4 GB say how big they are up front too, or Macs can't open them. */
const BIG_EXTRA = 20;

const extraSize = (entry: Entry<unknown>) =>
  entry.big ? 28 : entry.start >= LIMIT ? 12 : 0;

const needsZip64 = (entries: Entry<unknown>[], listStart: number) =>
  listStart >= LIMIT || entries.length >= 0xffff || entries.some((e) => e.big);

export function layoutZip<T extends ZipFile>(files: T[]): Layout<T> {
  let at = 0;
  const entries = files.map((file) => {
    const name = Buffer.from(file.path, "utf8");
    const big = file.size >= LIMIT;
    const start = at;
    const dataStart = start + HEADER + name.length + (big ? BIG_EXTRA : 0);
    const dataEnd = dataStart + file.size;
    at = dataEnd + (big ? 24 : 16);
    return { file, name, big, start, dataStart, dataEnd, end: at };
  });
  const list = entries.reduce(
    (sum, entry) => sum + LIST_ENTRY + entry.name.length + extraSize(entry),
    0,
  );
  const tail = needsZip64(entries, at) ? 56 + 20 + 22 : 22;
  return { entries, listStart: at, total: at + list + tail };
}

function writeDate(target: Buffer, at: number, time: number) {
  const date = new Date(time);
  // Zips can't say anything before 1980.
  const year = Math.min(127, Math.max(0, date.getUTCFullYear() - 1980));
  target.writeUInt16LE(
    (date.getUTCSeconds() >> 1) |
      (date.getUTCMinutes() << 5) |
      (date.getUTCHours() << 11),
    at,
  );
  target.writeUInt16LE(
    date.getUTCDate() | ((date.getUTCMonth() + 1) << 5) | (year << 9),
    at + 2,
  );
}

/** Before a file. Its checksum comes after it, because we don't know it yet. */
function header({ file, name, big }: Entry<ZipFile>) {
  const out = Buffer.alloc(HEADER);
  out.writeUInt32LE(0x04034b50, 0);
  out.writeUInt16LE(45, 4);
  out.writeUInt16LE(0x0808, 6);
  writeDate(out, 10, file.date);
  out.writeUInt16LE(name.length, 26);
  if (!big) return Buffer.concat([out, name]);
  out.writeUInt32LE(LIMIT, 18);
  out.writeUInt32LE(LIMIT, 22);
  out.writeUInt16LE(BIG_EXTRA, 28);
  const extra = Buffer.alloc(BIG_EXTRA);
  extra.writeUInt16LE(1, 0);
  extra.writeUInt16LE(BIG_EXTRA - 4, 2);
  extra.writeBigUInt64LE(BigInt(file.size), 4);
  extra.writeBigUInt64LE(BigInt(file.size), 12);
  return Buffer.concat([out, name, extra]);
}

/** After a file. */
function footer({ file, big }: Entry<ZipFile>, crc: number) {
  const out = Buffer.alloc(big ? 24 : 16);
  out.writeUInt32LE(0x08074b50, 0);
  out.writeUInt32LE(crc, 4);
  if (big) {
    out.writeBigUInt64LE(BigInt(file.size), 8);
    out.writeBigUInt64LE(BigInt(file.size), 16);
  } else {
    out.writeUInt32LE(file.size, 8);
    out.writeUInt32LE(file.size, 12);
  }
  return out;
}

/** The list of files at the very end. */
function fileList(layout: Layout<ZipFile>, crcs: Record<number, number>) {
  const { entries, listStart } = layout;
  const chunks = entries.map((entry, index) => {
    const { file, name, big, start } = entry;
    const crc = crcs[index];
    if (crc === undefined) throw new Error(`No checksum for file ${index}`);
    const extra = extraSize(entry);
    const out = Buffer.alloc(LIST_ENTRY + name.length + extra);
    out.writeUInt32LE(0x02014b50, 0);
    out.writeUInt16LE((3 << 8) | 45, 4);
    out.writeUInt16LE(45, 6);
    out.writeUInt16LE(0x0808, 8);
    writeDate(out, 12, file.date);
    out.writeUInt32LE(crc, 16);
    out.writeUInt32LE(big ? LIMIT : file.size, 20);
    out.writeUInt32LE(big ? LIMIT : file.size, 24);
    out.writeUInt16LE(name.length, 28);
    out.writeUInt16LE(extra, 30);
    // An ordinary file that anyone can read.
    out.writeUInt16LE(0o100644, 40);
    out.writeUInt32LE(extra ? LIMIT : start, 42);
    name.copy(out, LIST_ENTRY);
    if (extra) {
      let at = LIST_ENTRY + name.length;
      out.writeUInt16LE(1, at);
      out.writeUInt16LE(extra - 4, at + 2);
      at += 4;
      if (big) {
        out.writeBigUInt64LE(BigInt(file.size), at);
        out.writeBigUInt64LE(BigInt(file.size), at + 8);
        at += 16;
      }
      out.writeBigUInt64LE(BigInt(start), at);
    }
    return out;
  });
  const size = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const zip64 = needsZip64(entries, listStart);
  if (zip64) {
    const out = Buffer.alloc(56 + 20);
    out.writeUInt32LE(0x06064b50, 0);
    out.writeBigUInt64LE(BigInt(44), 4);
    out.writeUInt16LE(45, 12);
    out.writeUInt16LE(45, 14);
    out.writeBigUInt64LE(BigInt(entries.length), 24);
    out.writeBigUInt64LE(BigInt(entries.length), 32);
    out.writeBigUInt64LE(BigInt(size), 40);
    out.writeBigUInt64LE(BigInt(listStart), 48);
    out.writeUInt32LE(0x07064b50, 56);
    out.writeBigUInt64LE(BigInt(listStart + size), 64);
    out.writeUInt32LE(1, 72);
    chunks.push(out);
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(zip64 ? 0xffff : entries.length, 8);
  end.writeUInt16LE(zip64 ? 0xffff : entries.length, 10);
  end.writeUInt32LE(zip64 ? LIMIT : size, 12);
  end.writeUInt32LE(zip64 ? LIMIT : listStart, 16);
  chunks.push(end);
  return Buffer.concat(chunks);
}

export type ReadFile<T> = (
  file: T,
  from: number,
  to: number,
) => AsyncIterable<Uint8Array>;

/**
 * Bytes `from` up to `to` of the zip. The checksums it works out on the way go in
 * `crcs`, by the file's place in the zip. The end of the zip needs all of them.
 */
export async function* zipBytes<T extends ZipFile>(
  layout: Layout<T>,
  from: number,
  to: number,
  read: ReadFile<T>,
  crcs: Record<number, number>,
): AsyncGenerator<Uint8Array> {
  const cut = (bytes: Buffer, start: number) =>
    bytes.subarray(
      Math.max(0, from - start),
      Math.max(0, Math.min(bytes.length, to - start)),
    );
  for (const [index, entry] of layout.entries.entries()) {
    if (entry.end <= from) continue;
    if (entry.start >= to) break;
    const { dataStart, dataEnd, file } = entry;
    if (from < dataStart) yield cut(header(entry), entry.start);
    const first = Math.min(file.size, Math.max(0, from - dataStart));
    const last = Math.min(file.size, Math.max(0, to - dataStart));
    // Whoever writes a file's checksum has to see all of it, also the bytes that
    // went into the piece before.
    const closes = to > dataEnd;
    let at = closes ? 0 : first;
    let crc = 0;
    if (last > at) {
      for await (const chunk of read(file, at, last)) {
        if (closes) crc = crc32(chunk, crc);
        const skip = Math.max(0, first - at);
        at += chunk.byteLength;
        if (skip < chunk.byteLength) yield chunk.subarray(skip);
      }
      if (at !== last) throw new Error("A file isn't as long as it should be");
    }
    if (closes) {
      crcs[index] = crc;
      yield cut(footer(entry, crc), dataEnd);
    }
  }
  if (to > layout.listStart) {
    yield cut(fileList(layout, crcs), layout.listStart);
  }
}

const MB = 1024 ** 2;
/** Storage takes 10,000 parts at most, and wants them all the same size. */
export function partSize(total: number) {
  return Math.max(1, Math.ceil(total / (16 * MB * 9000))) * 16 * MB;
}
const PARTS_AT_ONCE = 16;

/**
 * Who makes which parts. The last piece has the list of files, so that one has to
 * wait for the others.
 */
export function splitWork(layout: Layout<unknown>, size: number) {
  const parts = Math.ceil(layout.total / size);
  const lastFrom = Math.min(parts - 1, Math.floor(layout.listStart / size));
  const pieces: { from: number; to: number }[] = [];
  for (let from = 0; from < lastFrom; from += PARTS_AT_ONCE) {
    pieces.push({ from, to: Math.min(lastFrom, from + PARTS_AT_ONCE) });
  }
  pieces.push({ from: lastFrom, to: parts });
  return pieces;
}
