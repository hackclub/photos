import { randomUUID } from "node:crypto";
import { desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { parseList } from "@/features/api/list";
import { listApiMedia, toApiMedia } from "@/features/api/media";
import { reserveFor, resolveOwner } from "@/features/api/owner";
import {
  discardUpload,
  processUpload,
  saveUpload,
} from "@/features/uploads/store";
import { mediaFileProblem } from "@/lib/media-files";
import { isUuid } from "@/lib/uuid";
import type { ApiKeyAuth } from "@/server/auth/api-key";
import { canUploadToEvent } from "@/server/auth/permissions";
import { db } from "@/server/db";
import { eventParticipants, events, mediaTags, tags } from "@/server/db/schema";
import { ensure } from "@/server/errors";
import { apiRoute, apiUploadRoute } from "@/server/http";
import { withFinalizeSlot } from "@/server/media/images";
import { originalKey } from "@/server/media/keys";
import { remainingStorage } from "@/server/media/quota";
import { putObject } from "@/server/media/storage";

export const maxDuration = 120;
/** Vercel doesn't let bigger requests through. The website takes any size. */
const MAX_BYTES = 4 * 1024 * 1024;

export const GET = apiRoute("Listing media", async ({ request, auth }) => {
  const query = parseList(request, 100, {
    event: z.string().optional(),
    type: z.enum(["photo", "video"]).optional(),
    random: z.stringbool().default(false),
  });
  return {
    data: await listApiMedia(auth, query),
    pagination: query.pagination,
  };
});

/** The album that was asked for, or the one they joined last. */
async function findAlbum(auth: ApiKeyAuth, eventId: string | null) {
  ensure(!eventId || isUuid(eventId), "Invalid event ID");
  const latest = eventId
    ? null
    : await db.query.eventParticipants.findFirst({
        where: eq(eventParticipants.userId, auth.viewer.id),
        orderBy: [desc(eventParticipants.joinedAt)],
        columns: { eventId: true },
      });
  const wanted = eventId ?? latest?.eventId;
  ensure(wanted, "eventId is required");
  const album = await db.query.events.findFirst({
    where: eq(events.id, wanted),
  });
  ensure(album, "Album not found", 404);
  ensure(
    auth.isAdmin || (await canUploadToEvent(auth.viewer, album)),
    "Not a participant or admin",
    403,
  );
  return album;
}

function parseMetadata(value: string | null) {
  const parsed = z
    .preprocess(
      (raw) => (raw ? JSON.parse(String(raw)) : undefined),
      z.record(z.string(), z.unknown()).optional(),
    )
    .catch(undefined)
    .safeParse(value);
  return parsed.data;
}

const parseTags = (value: string | null) =>
  [
    ...new Set(
      (value ?? "")
        .split(",")
        .map((tag) => tag.trim().toLowerCase())
        .filter((tag) => /^[a-z0-9][a-z0-9 -]{0,38}[a-z0-9]$/.test(tag)),
    ),
  ].slice(0, 25);

async function addTags(mediaId: string, names: string[]) {
  if (names.length === 0) return;
  await db
    .insert(tags)
    .values(names.map((name) => ({ name })))
    .onConflictDoNothing();
  const rows = await db.query.tags.findMany({
    where: inArray(tags.name, names),
    columns: { id: true },
  });
  await db
    .insert(mediaTags)
    .values(rows.map((tag) => ({ mediaId, tagId: tag.id })))
    .onConflictDoNothing();
}

export const POST = apiUploadRoute("Uploading", async ({ request, auth }) => {
  const length = Number(request.headers.get("content-length"));
  ensure(length, "Content-Length is required", 411);
  ensure(length <= MAX_BYTES, "API uploads are limited to 4MB", 413);

  const form = await request.formData();
  const text = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" && value ? value : null;
  };
  const file = form.get("file");
  ensure(file instanceof File, "file is required");
  const problem = mediaFileProblem(file);
  ensure(!problem, problem ?? "");

  const uploadAs = text("uploadedById");
  const locked = ["true", "1"].includes(text("globalAdminOnlyDelete") ?? "");
  ensure(
    auth.isAdmin || !(uploadAs || locked),
    "uploadedById and globalAdminOnlyDelete need an admin API key",
    403,
  );
  const album = await findAlbum(auth, text("eventId"));
  const owner = uploadAs
    ? await resolveOwner(uploadAs)
    : { userId: auth.viewer.id, pending: null };
  ensure(
    auth.isAdmin || file.size <= (await remainingStorage(owner.userId)),
    "Storage limit exceeded",
    403,
  );

  const id = randomUUID();
  const key = originalKey(id, file.name);
  const names = parseTags(text("tags"));
  const row = await withFinalizeSlot(async () => {
    const buffer = Buffer.from(await file.arrayBuffer());
    try {
      const image = file.type.startsWith("image/")
        ? await processUpload(id, buffer)
        : undefined;
      await putObject(key, buffer, file.type);
      return await saveUpload({
        id,
        album,
        uploadedById: owner.userId,
        actorId: auth.viewer.id,
        key,
        filename: file.name,
        mimeType: file.type,
        fileSize: buffer.length,
        image,
        globalAdminOnlyDelete: locked,
        apiKeyId: auth.keyId,
        metadata: {
          ...parseMetadata(text("metadata")),
          uploadedVia: "api",
          apiKeyName: auth.keyName,
        },
      });
    } catch (error) {
      await discardUpload(id, key);
      throw error;
    }
  });
  if (owner.pending) await reserveFor(id, owner.pending, auth.viewer.id);
  await addTags(id, names);
  return Response.json(
    { data: { ...toApiMedia({ ...row, event: album }, auth), tags: names } },
    { status: 201 },
  );
});
