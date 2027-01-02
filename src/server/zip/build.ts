import { createHash, randomUUID } from "node:crypto";
import {
  GetObjectCommand,
  HeadObjectCommand,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { and, eq, gt, lte, sql } from "drizzle-orm";
import { db } from "@/server/db";
import {
  dataExports,
  type StoredZipFile,
  zipBuilds,
  zipPieces,
} from "@/server/db/schema";
import { withJobLease } from "@/server/jobs/lease";
import { logger } from "@/server/logger";
import {
  abortMultipartUpload,
  completeMultipartUpload,
  createMultipartUpload,
  deleteFromS3,
  getSignedOriginalUrl,
  S3_BUCKET_NAME,
  s3Client,
} from "@/server/media/storage";
import {
  type Layout,
  layoutZip,
  partSize,
  splitWork,
  zipBytes,
} from "./format";

/**
 * Big zips, made in storage. The work is cut into pieces of a few hundred MB, and
 * several servers each make some. If one dies, another picks up its piece. You
 * then download the finished file straight from storage, so there's no time
 * limit, and a download that breaks off can go on where it was.
 */

const HOUR = 60 * 60 * 1000;
/** Workers per zip. */
const WORKERS = 6;
const TRIES = 5;
/** Uploads per worker. Each one is a part in memory. */
const UPLOADS = 3;
/** Small files are asked for before it's their turn. */
const AHEAD = 6;
/** Stop taking new pieces after this. The server itself gets 800 seconds. */
const WORK_FOR = 480_000;
const LINK_GOOD_FOR = 6 * HOUR;

export type ZipSource = Pick<
  StoredZipFile,
  "id" | "key" | "path" | "date" | "ours"
>;
type Build = typeof zipBuilds.$inferSelect;

/** Runs `work` on everything, a few at a time. */
async function each<T>(
  list: T[],
  atOnce: number,
  work: (item: T, index: number) => Promise<void>,
) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(atOnce, list.length) }, async () => {
      while (next < list.length) {
        const index = next++;
        await work(list[index], index);
      }
    }),
  );
}

export function fingerprintOf(scope: string, files: ZipSource[]) {
  const hash = createHash("sha256").update(scope);
  for (const { id, key, path } of files) hash.update(`\n${id}|${key}|${path}`);
  return hash.digest("hex");
}

/**
 * Starts a zip, or finds the one that's already there: when everyone downloads
 * the same album after an event, it's only made once.
 */
export async function startZip({
  id = randomUUID(),
  scope,
  files,
  eventId,
  userId,
}: {
  id?: string;
  scope: string;
  files: ZipSource[];
  eventId?: string;
  userId?: string;
}) {
  const fingerprint = fingerprintOf(scope, files);
  for (let attempt = 0; attempt < 3; attempt++) {
    const [made] = await db
      .insert(zipBuilds)
      .values({
        id,
        fingerprint,
        eventId,
        userId,
        s3Key: `exports/${id}/archive.zip`,
        files: files.map((file) => ({ ...file, size: 0 })),
        expiresAt: new Date(Date.now() + 6 * HOUR),
      })
      .onConflictDoNothing({ target: zipBuilds.fingerprint })
      .returning({ id: zipBuilds.id });
    if (made) return made.id;
    const old = await db.query.zipBuilds.findFirst({
      where: eq(zipBuilds.fingerprint, fingerprint),
      columns: { id: true, status: true, expiresAt: true },
    });
    if (!old) continue;
    if (old.status !== "failed" && old.expiresAt > new Date()) {
      if (old.status === "ready") {
        // Someone still wants it.
        await db
          .update(zipBuilds)
          .set({ expiresAt: new Date(Date.now() + 24 * HOUR) })
          .where(eq(zipBuilds.id, old.id));
      }
      return old.id;
    }
    await removeZip(old.id);
  }
  throw new Error("Could not start a zip");
}

/** Asks storage how big everything really is, and cuts up the work. */
async function plan(build: Build) {
  const found: (StoredZipFile | null)[] = build.files.map(() => null);
  const missing: string[] = [];
  await each(build.files, 48, async (file, index) => {
    try {
      const head = await s3Client.send(
        new HeadObjectCommand({ Bucket: S3_BUCKET_NAME, Key: file.key }),
      );
      found[index] = {
        ...file,
        size: head.ContentLength ?? 0,
        etag: head.ETag,
      };
    } catch (error) {
      const status = (error as { $metadata?: { httpStatusCode?: number } })
        .$metadata?.httpStatusCode;
      // Anything else is storage having a moment, not a photo that's gone.
      if (status !== 404) throw error;
      missing.push(file.id);
    }
  });
  if (missing.length > 0) {
    logger.error({ zip: build.id, missing }, "photos missing from storage");
  }
  const files = found.filter((file): file is StoredZipFile => file !== null);
  if (files.length === 0) throw new Error("Nothing to put in the zip");
  const layout = layoutZip(files);
  const size = partSize(layout.total);
  const pieces = splitWork(layout, size);
  const uploadId = await createMultipartUpload(build.s3Key, "application/zip");
  await db.transaction(async (tx) => {
    await tx
      .update(zipBuilds)
      .set({ files, missing, uploadId, partBytes: size, bytes: layout.total })
      .where(eq(zipBuilds.id, build.id));
    for (let i = 0; i < pieces.length; i += 1000) {
      await tx.insert(zipPieces).values(
        pieces.slice(i, i + 1000).map((piece, j) => ({
          buildId: build.id,
          n: i + j,
          fromPart: piece.from,
          toPart: piece.to,
          last: i + j === pieces.length - 1,
        })),
      );
    }
  });
}

/** Takes a piece nobody is working on. The last one only when it's alone. */
async function claim(buildId: string) {
  const taken = await db.execute<{ n: number }>(sql`
    update zip_pieces set lease_until = now() + interval '45 seconds', tries = tries + 1
    where build_id = ${buildId} and n = (
      select p.n from zip_pieces p
      where p.build_id = ${buildId} and not p.done and p.tries < ${TRIES}
        and (p.lease_until is null or p.lease_until < now())
        and (not p.last or not exists (
          select 1 from zip_pieces o
          where o.build_id = ${buildId} and not o.done and not o.last))
        and (select count(*) from zip_pieces b
          where b.build_id = ${buildId} and not b.done
            and b.lease_until > now()) < ${WORKERS}
      order by p.n limit 1 for update skip locked)
    returning n`);
  const n = [...taken][0]?.n;
  if (n === undefined) return null;
  return (
    (await db.query.zipPieces.findFirst({
      where: and(eq(zipPieces.buildId, buildId), eq(zipPieces.n, n)),
    })) ?? null
  );
}

/** Reads files from storage. If it hangs up halfway, this goes on from there. */
function reader(
  layout: Layout<StoredZipFile>,
  from: number,
  to: number,
  signal: AbortSignal,
) {
  const ask = (file: StoredZipFile, start: number, end: number) => {
    const answer = s3Client.send(
      new GetObjectCommand({
        Bucket: S3_BUCKET_NAME,
        Key: file.key,
        IfMatch: file.etag,
        Range: `bytes=${start}-${end - 1}`,
      }),
      { abortSignal: signal },
    );
    // It may fail before anyone is waiting for it.
    answer.catch(() => {});
    return answer;
  };
  // Only whole files that fit in this piece, or they'd be asked for wrong.
  const soon = layout.entries.filter(
    (entry) =>
      entry.start >= from &&
      entry.dataEnd < to &&
      entry.file.size > 0 &&
      entry.file.size < 32 * 1024 ** 2,
  );
  const place = new Map(soon.map((entry, index) => [entry.file.id, index]));
  const asked = new Map<string, ReturnType<typeof ask>>();

  return async function* read(file: StoredZipFile, start: number, end: number) {
    const index = place.get(file.id);
    if (index !== undefined) {
      for (const entry of soon.slice(index, index + AHEAD)) {
        const { id, size } = entry.file;
        if (!asked.has(id)) asked.set(id, ask(entry.file, 0, size));
      }
    }
    let at = start;
    let tries = 0;
    let answer = asked.get(file.id) ?? ask(file, start, end);
    asked.delete(file.id);
    while (at < end) {
      try {
        const { Body } = await answer;
        for await (const chunk of Body as AsyncIterable<Uint8Array>) {
          at += chunk.byteLength;
          tries = 0;
          yield chunk;
        }
        if (at < end) throw new Error("Storage stopped early");
      } catch (error) {
        if (signal.aborted || ++tries >= 4) throw error;
        await new Promise((resolve) => setTimeout(resolve, 250 * tries));
        answer = ask(file, at, end);
      }
    }
  };
}

async function makePiece(
  build: Build & { uploadId: string; partBytes: number },
  layout: Layout<StoredZipFile>,
  piece: typeof zipPieces.$inferSelect,
) {
  const mine = and(eq(zipPieces.buildId, build.id), eq(zipPieces.n, piece.n));
  const stop = new AbortController();
  const heartbeat = setInterval(() => {
    db.update(zipPieces)
      .set({ leaseUntil: sql`now() + interval '45 seconds'` })
      .where(and(mine, eq(zipPieces.done, false)))
      .catch(() => {});
  }, 12_000);
  const uploads = new Set<Promise<void>>();
  const etags: Record<number, string> = {};
  const crcs: Record<number, number> = {};
  const upload = async (part: number, body: Buffer) => {
    const { ETag } = await s3Client.send(
      new UploadPartCommand({
        Bucket: S3_BUCKET_NAME,
        Key: build.s3Key,
        UploadId: build.uploadId,
        PartNumber: part + 1,
        Body: body,
        ContentLength: body.length,
      }),
      { abortSignal: stop.signal },
    );
    if (!ETag) throw new Error("Storage didn't confirm a part");
    etags[part] = ETag;
  };
  const queue = async (part: number, body: Buffer) => {
    while (uploads.size >= UPLOADS) await Promise.race(uploads);
    const job: Promise<void> = upload(part, body).finally(() =>
      uploads.delete(job),
    );
    job.catch(() => {});
    uploads.add(job);
  };
  try {
    if (piece.last) {
      const others = await db
        .select({ crcs: zipPieces.crcs })
        .from(zipPieces)
        .where(and(eq(zipPieces.buildId, build.id), eq(zipPieces.done, true)));
      for (const other of others) Object.assign(crcs, other.crcs);
    }
    const from = piece.fromPart * build.partBytes;
    const to = Math.min(layout.total, piece.toPart * build.partBytes);
    const sizeOf = (part: number) =>
      Math.min(build.partBytes, layout.total - part * build.partBytes);
    let part = piece.fromPart;
    let body = Buffer.allocUnsafe(sizeOf(part));
    let filled = 0;
    const read = reader(layout, from, to, stop.signal);
    for await (const bytes of zipBytes(layout, from, to, read, crcs)) {
      let rest = bytes;
      while (rest.byteLength > 0) {
        const take = Math.min(rest.byteLength, body.length - filled);
        body.set(rest.subarray(0, take), filled);
        filled += take;
        rest = rest.subarray(take);
        if (filled === body.length) {
          await queue(part++, body);
          filled = 0;
          if (part < piece.toPart) body = Buffer.allocUnsafe(sizeOf(part));
        }
      }
    }
    await Promise.all(uploads);
    if (Object.keys(etags).length !== piece.toPart - piece.fromPart) {
      throw new Error("Not every part was made");
    }
    if (piece.last) await finish(build, etags, layout.total);
    await db
      .update(zipPieces)
      .set({ done: true, leaseUntil: null, etags, crcs })
      .where(mine);
  } catch (error) {
    stop.abort();
    throw error;
  } finally {
    clearInterval(heartbeat);
  }
}

async function finish(
  build: Build & { uploadId: string },
  lastEtags: Record<number, string>,
  total: number,
) {
  const done = await db
    .select({ etags: zipPieces.etags })
    .from(zipPieces)
    .where(and(eq(zipPieces.buildId, build.id), eq(zipPieces.done, true)));
  const etags: Record<string, string> = Object.assign(
    {},
    ...done.map((piece) => piece.etags),
    lastEtags,
  );
  const sizeInStorage = async () =>
    (
      await s3Client.send(
        new HeadObjectCommand({ Bucket: S3_BUCKET_NAME, Key: build.s3Key }),
      )
    ).ContentLength;
  try {
    await completeMultipartUpload(
      build.s3Key,
      build.uploadId,
      Object.entries(etags)
        .map(([part, ETag]) => ({ ETag, PartNumber: Number(part) + 1 }))
        .sort((a, b) => a.PartNumber - b.PartNumber),
    );
  } catch (error) {
    // Maybe it worked the time before, and only the answer got lost.
    if ((await sizeInStorage().catch(() => null)) !== total) throw error;
  }
  const now = new Date();
  await db
    .update(zipBuilds)
    .set({
      status: "ready",
      readyAt: now,
      expiresAt: new Date(now.getTime() + (build.userId ? 48 : 24) * HOUR),
    })
    .where(eq(zipBuilds.id, build.id));
  await db
    .update(dataExports)
    .set({ status: "completed", completedAt: now })
    .where(eq(dataExports.s3Key, build.s3Key));
  await removeOurs(build);
  logger.info({ zip: build.id, bytes: total }, "zip is ready");
}

/** Files we only wrote to put them in the zip. */
async function removeOurs(build: Pick<Build, "files">) {
  for (const file of build.files) {
    if (file.ours) await deleteFromS3(file.key).catch(() => {});
  }
}

async function fail(build: Build, error: unknown) {
  logger.error({ zip: build.id, error }, "zip failed");
  await db
    .update(zipBuilds)
    .set({ status: "failed", expiresAt: new Date(Date.now() + HOUR) })
    .where(eq(zipBuilds.id, build.id));
  await db
    .update(dataExports)
    .set({ status: "failed" })
    .where(eq(dataExports.s3Key, build.s3Key));
  if (build.uploadId) {
    await abortMultipartUpload(build.s3Key, build.uploadId).catch(() => {});
  }
  await removeOurs(build);
}

/** Works on a zip until there's nothing left to do, or time is up. */
export async function workOnZip(id: string) {
  const until = Date.now() + WORK_FOR;
  const load = () =>
    db.query.zipBuilds.findFirst({ where: eq(zipBuilds.id, id) });
  let build = await load();
  if (build?.status !== "building") return;
  if (!build.uploadId) {
    const planned = await withJobLease(`zip-plan:${id}`, 300, async () => {
      const now = await load();
      if (now?.status !== "building" || now.uploadId) return;
      await plan(now).catch((error) => fail(now, error));
    });
    if (!planned.acquired) return;
    build = await load();
  }
  if (build?.status !== "building" || !build.uploadId || !build.partBytes) {
    return;
  }
  const { uploadId, partBytes } = build;
  const layout = layoutZip(build.files);
  while (Date.now() < until) {
    const piece = await claim(id);
    if (!piece) return;
    try {
      await makePiece({ ...build, uploadId, partBytes }, layout, piece);
    } catch (error) {
      // Someone pressed Stop.
      if ((await zipStatus(id))?.state !== "building") return;
      if (piece.tries >= TRIES) return await fail(build, error);
      logger.warn({ zip: id, piece: piece.n, error }, "zip piece failed");
      await db
        .update(zipPieces)
        .set({ leaseUntil: sql`now() + interval '3 seconds'` })
        .where(and(eq(zipPieces.buildId, id), eq(zipPieces.n, piece.n)));
      await new Promise((resolve) => setTimeout(resolve, 3500));
    }
  }
}

/** How far it is, and if it could use another worker. */
export async function zipStatus(id: string) {
  const build = await db.query.zipBuilds.findFirst({
    where: eq(zipBuilds.id, id),
    columns: { status: true, bytes: true, uploadId: true, expiresAt: true },
  });
  if (!build || build.expiresAt <= new Date()) return null;
  if (build.status !== "building") {
    return {
      state: build.status,
      progress: build.status === "ready" ? 100 : 0,
      bytes: build.bytes,
      needsWork: false,
    };
  }
  const [count] = await db
    .select({
      all: sql<number>`count(*)`.mapWith(Number),
      done: sql<number>`count(*) filter (where ${zipPieces.done})`.mapWith(
        Number,
      ),
      busy: sql<number>`count(*) filter (where not ${zipPieces.done} and ${zipPieces.leaseUntil} > now())`.mapWith(
        Number,
      ),
    })
    .from(zipPieces)
    .where(eq(zipPieces.buildId, id));
  return {
    state: build.status,
    progress: count.all ? Math.floor((count.done / count.all) * 100) : 0,
    bytes: build.bytes,
    needsWork:
      !build.uploadId ||
      (count.busy < WORKERS && count.all - count.done > count.busy),
  };
}

/**
 * A link to the finished zip. Null if one of its photos was deleted or blurred
 * since; then that zip has to go.
 */
export async function zipLink(
  id: string,
  now: { id: string; key: string }[],
  filename: string,
) {
  const build = await db.query.zipBuilds.findFirst({
    where: and(eq(zipBuilds.id, id), eq(zipBuilds.status, "ready")),
  });
  if (!build) return null;
  const keys = new Map(now.map((file) => [file.id, file.key]));
  if (
    build.files.some((file) => !file.ours && keys.get(file.id) !== file.key)
  ) {
    await removeZip(id);
    return null;
  }
  return {
    url: await getSignedOriginalUrl(build.s3Key, {
      contentType: "application/zip",
      disposition: `attachment; filename="${filename}"`,
      expiresIn: LINK_GOOD_FOR / 1000,
      cacheControl: "private, no-store",
    }),
    bytes: build.bytes,
    missing: build.missing,
  };
}

export async function removeZip(id: string) {
  const build = await db.query.zipBuilds.findFirst({
    where: eq(zipBuilds.id, id),
  });
  if (!build) return;
  if (build.status === "building" && build.uploadId) {
    await abortMultipartUpload(build.s3Key, build.uploadId).catch(() => {});
  }
  await deleteFromS3(build.s3Key);
  await removeOurs(build);
  await db.delete(zipBuilds).where(eq(zipBuilds.id, id));
}

/** Throws old zips away and goes on with the ones that got stuck. */
export async function tendZips() {
  const old = await db
    .select({ id: zipBuilds.id })
    .from(zipBuilds)
    .where(lte(zipBuilds.expiresAt, new Date()))
    .limit(200);
  for (const { id } of old) {
    await removeZip(id).catch((error) =>
      logger.error({ zip: id, error }, "could not remove an old zip"),
    );
  }
  const open = await db
    .select({ id: zipBuilds.id })
    .from(zipBuilds)
    .where(
      and(
        eq(zipBuilds.status, "building"),
        gt(zipBuilds.expiresAt, new Date()),
      ),
    )
    .orderBy(zipBuilds.createdAt)
    .limit(4);
  await Promise.all(open.map(({ id }) => workOnZip(id)));
  return { removed: old.length, open: open.length };
}
