import {
  GetObjectCommand,
  type GetObjectCommandOutput,
} from "@aws-sdk/client-s3";
import { eq } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { verifySessionToken } from "@/lib/auth";
import { getUserContext } from "@/lib/auth-api";
import { db } from "@/lib/db";
import { media, users } from "@/lib/db/schema";
import { logger } from "@/lib/logger";
import { mediaCachePolicy } from "@/lib/media/cache-policy";
import {
  type DerivativeKind,
  derivativeKey,
  ensureDerivative,
} from "@/lib/media/derivatives";
import {
  getSignedOriginalUrl,
  getSignedUploadUrl,
  S3_BUCKET_NAME,
  s3Client,
} from "@/lib/media/s3";
import { isMissingObject } from "@/lib/media/storage-errors";
import {
  getDerivativeSourceTag,
  getThumbnailS3Key,
} from "@/lib/media/thumbnail";
import {
  type MediaVariant,
  parseMediaImageFormat,
  parseMediaImageSize,
  verifyMediaAccess,
} from "@/lib/media/urls";
import { ALLOWED_IMAGE_TYPES } from "@/lib/media/validation";
import { can } from "@/lib/policy";
import { contentDispositionFilename } from "@/lib/safe-filename";

async function fetchMediaObject(
  key: string,
  request: NextRequest,
  range?: string,
) {
  return await s3Client.send(
    new GetObjectCommand({
      Bucket: S3_BUCKET_NAME,
      Key: key,
      Range: range,
      IfNoneMatch: request.headers.get("if-none-match") ?? undefined,
      IfModifiedSince: request.headers.get("if-modified-since")
        ? new Date(request.headers.get("if-modified-since") as string)
        : undefined,
    }),
    { abortSignal: request.signal },
  );
}

async function isAllowedToViewMedia(
  mediaItem: {
    id: string;
    eventId?: string | null;
    event?: { visibility: string };
  },
  request: NextRequest,
) {
  if (mediaItem.event?.visibility === "public") {
    return true;
  }
  let { user } = await getUserContext();
  if (!user) {
    const mobileToken = request.nextUrl.searchParams.get("mobileToken");
    const sessionUser = mobileToken
      ? await verifySessionToken(mobileToken)
      : null;
    if (sessionUser) {
      const dbUser = await db.query.users.findFirst({
        where: eq(users.id, sessionUser.id),
        columns: {
          id: true,
          slackId: true,
          isGlobalAdmin: true,
          isBanned: true,
        },
        with: {
          seriesAdminRoles: { columns: { seriesId: true } },
          eventAdminRoles: { columns: { eventId: true } },
        },
      });
      if (dbUser && !dbUser.isBanned) {
        user = {
          id: dbUser.id,
          slackId: dbUser.slackId,
          isGlobalAdmin: dbUser.isGlobalAdmin,
          isBanned: dbUser.isBanned || false,
          seriesAdmins: dbUser.seriesAdminRoles,
          eventAdmins: dbUser.eventAdminRoles,
        };
      }
    }
  }
  if (user) {
    return await can(user, "view", "media", mediaItem);
  }
  return false;
}

const BROWSER_SAFE_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
]);
const MAX_FALLBACK_BYTES = 30 * 1024 * 1024;

function imageHeaders(
  s3Response: GetObjectCommandOutput,
  cache: string,
  contentType: string,
) {
  const headers = new Headers();
  headers.set("Content-Type", contentType);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Cache-Control", cache);
  headers.set(
    "CDN-Cache-Control",
    cache.startsWith("public") ? cache : "no-store",
  );
  if (s3Response.ContentLength) {
    headers.set("Content-Length", String(s3Response.ContentLength));
  }
  if (s3Response.ETag) headers.set("ETag", s3Response.ETag);
  if (s3Response.LastModified) {
    headers.set("Last-Modified", s3Response.LastModified.toUTCString());
  }
  headers.set("Content-Disposition", "inline");
  return headers;
}

// Image thumbnails/display sizes. A derivative that does not exist yet is
// generated before responding. Temporary failures remain retryable.
async function serveDerivative({
  request,
  kind,
  mediaItem,
}: {
  request: NextRequest;
  kind: DerivativeKind;
  mediaItem: {
    id: string;
    mimeType: string;
    s3Key: string;
    blurStatus: string | null;
    event: { visibility: string };
  };
}) {
  const tag = getDerivativeSourceTag(mediaItem.blurStatus);
  const key = derivativeKey(mediaItem.id, tag, kind);
  // A signature authorizes this request; it does not make private media public.
  // Keep moderation/privacy changes revalidatable rather than immutable for a year.
  const cache = mediaCachePolicy(
    mediaItem.event.visibility,
    mediaItem.blurStatus,
  );
  const notModified = () =>
    new NextResponse(null, {
      status: 304,
      headers: {
        "Cache-Control": cache,
        "CDN-Cache-Control": cache.startsWith("public") ? cache : "no-store",
      },
    });
  let response: GetObjectCommandOutput | null = null;
  let fetchError: unknown = null;
  try {
    response = await fetchMediaObject(key, request);
  } catch (error: any) {
    if (error?.$metadata?.httpStatusCode === 304) {
      return notModified();
    }
    fetchError = error;
  }
  // Regeneration cannot fix an outage or permission error; it only adds a
  // full-size download and decode in front of the same failure.
  if (!response && (!fetchError || isMissingObject(fetchError))) {
    try {
      await ensureDerivative({
        mediaId: mediaItem.id,
        // Small thumbnails can be made from the stored 720px derivative, avoiding
        // another full original download/decode on a cold request.
        sourceKey:
          kind === "s"
            ? await ensureDerivative({
                mediaId: mediaItem.id,
                sourceKey: mediaItem.s3Key,
                tag,
                kind: "t",
              })
            : mediaItem.s3Key,
        tag,
        kind,
      });
      response = await fetchMediaObject(key, request);
    } catch (error: any) {
      if (error?.$metadata?.httpStatusCode === 304) {
        return notModified();
      }
      logger.error(
        { mediaId: mediaItem.id, kind, error },
        "derivative unavailable; falling back to original",
      );
    }
  }
  if (response) {
    return new NextResponse(response.Body as ReadableStream, {
      status: 200,
      headers: imageHeaders(response, cache, "image/jpeg"),
    });
  }
  // Last resort: stream the original when the browser can render it as-is.
  if (kind === "d" && BROWSER_SAFE_IMAGE_TYPES.has(mediaItem.mimeType)) {
    try {
      const original = await fetchMediaObject(mediaItem.s3Key, request);
      if ((original.ContentLength ?? 0) <= MAX_FALLBACK_BYTES) {
        return new NextResponse(original.Body as ReadableStream, {
          status: 200,
          headers: imageHeaders(
            original,
            "private, no-store",
            original.ContentType || mediaItem.mimeType,
          ),
        });
      }
    } catch {}
  }
  return new NextResponse("Image temporarily unavailable", {
    status: 503,
    headers: { "Cache-Control": "no-store", "Retry-After": "2" },
  });
}

const videoThumbnailUploadGlobal = globalThis as typeof globalThis & {
  __photosPendingVideoThumbnailUploads?: Map<string, Promise<string>>;
};
const pendingVideoThumbnailUploads =
  videoThumbnailUploadGlobal.__photosPendingVideoThumbnailUploads ?? new Map();
videoThumbnailUploadGlobal.__photosPendingVideoThumbnailUploads =
  pendingVideoThumbnailUploads;

export async function POST(
  request: NextRequest,
  {
    params,
  }: {
    params: Promise<{
      mediaId: string;
      variant?: string[];
    }>;
  },
) {
  const { mediaId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(mediaId)) {
    return new NextResponse("Media not found", { status: 404 });
  }
  const mediaItem = await db.query.media.findFirst({
    where: eq(media.id, mediaId),
    columns: {
      id: true,
      mimeType: true,
      thumbnailS3Key: true,
      blurStatus: true,
    },
    with: {
      event: {
        columns: {
          visibility: true,
        },
      },
    },
  });
  if (!mediaItem) {
    return new NextResponse("Media not found", { status: 404 });
  }
  if (!mediaItem.mimeType.startsWith("video/")) {
    return NextResponse.json(
      { error: "Video thumbnails are generated client-side" },
      { status: 415 },
    );
  }
  if (mediaItem.blurStatus === "pending") {
    return NextResponse.json(
      { error: "This media is currently under review" },
      { status: 423 },
    );
  }
  if (!(await isAllowedToViewMedia(mediaItem, request))) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  const canonicalThumbnailS3Key = getThumbnailS3Key(mediaItem.id);
  if (mediaItem.thumbnailS3Key) {
    return NextResponse.json({ uploadUrl: null, exists: true });
  }
  const existing = pendingVideoThumbnailUploads.get(mediaItem.id);
  if (existing) {
    try {
      return NextResponse.json({ uploadUrl: await existing, exists: false });
    } catch {
      return NextResponse.json(
        { error: "Thumbnail upload URL generation failed" },
        { status: 500 },
      );
    }
  }
  const generation = getSignedUploadUrl(
    canonicalThumbnailS3Key,
    "image/jpeg",
    5 * 60,
  );
  pendingVideoThumbnailUploads.set(mediaItem.id, generation);
  try {
    const uploadUrl = await generation;
    return NextResponse.json({ uploadUrl, exists: false });
  } catch (error) {
    logger.error("Failed to generate video thumbnail upload URL:", error);
    return NextResponse.json(
      { error: "Thumbnail upload URL generation failed" },
      { status: 500 },
    );
  } finally {
    if (pendingVideoThumbnailUploads.get(mediaItem.id) === generation) {
      pendingVideoThumbnailUploads.delete(mediaItem.id);
    }
  }
}

export async function GET(
  request: NextRequest,
  {
    params,
  }: {
    params: Promise<{
      mediaId: string;
      variant?: string[];
    }>;
  },
) {
  const { mediaId, variant: variantPath } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(mediaId)) {
    return new NextResponse("Media not found", { status: 404 });
  }
  const variant = variantPath?.[0];
  if (variant && !["thumbnail", "original"].includes(variant)) {
    return new NextResponse("Not found", { status: 404 });
  }
  if (variant === "original") {
    return new NextResponse("Not found", { status: 404 });
  }
  const searchParams = request.nextUrl.searchParams;
  const download = searchParams.get("download") === "true";
  const size = parseMediaImageSize(searchParams.get("size"));
  const format =
    parseMediaImageFormat(searchParams.get("fmt")) === "avif" ? "avif" : null;
  const mediaVariant: MediaVariant =
    variant === "thumbnail" ? "thumbnail" : "original";
  const signatureValid = verifyMediaAccess(
    mediaId,
    mediaVariant,
    size,
    searchParams.get("sig"),
    format,
  );
  const requestRange = request.headers.get("range") ?? undefined;
  if (requestRange && !/^bytes=\d*-\d*(,\d*-\d*)?$/.test(requestRange)) {
    return new NextResponse("Invalid range", { status: 416 });
  }
  const mediaItem = await db.query.media.findFirst({
    where: eq(media.id, mediaId),
    columns: {
      id: true,
      mimeType: true,
      thumbnailS3Key: true,
      blurStatus: true,
      s3Key: true,
      filename: true,
      uploadedById: true,
      eventId: true,
    },
    with: {
      event: {
        columns: {
          visibility: true,
        },
      },
    },
  });
  if (!mediaItem) {
    return new NextResponse("Media not found", { status: 404 });
  }
  if (mediaItem.blurStatus === "pending") {
    return new NextResponse(
      "This photo is currently under review. Come back later.",
      { status: 423 },
    );
  }
  const isAllowed =
    signatureValid || (await isAllowedToViewMedia(mediaItem, request));
  if (!isAllowed) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  if (
    mediaItem.mimeType.startsWith("image/") &&
    !ALLOWED_IMAGE_TYPES.includes(mediaItem.mimeType)
  ) {
    return new NextResponse("Unsupported image format", {
      status: 415,
    });
  }
  if (
    variant === "thumbnail" &&
    mediaItem.mimeType.startsWith("video/") &&
    !mediaItem.thumbnailS3Key
  ) {
    return new NextResponse("Thumbnail not available", { status: 404 });
  }
  if (mediaItem.mimeType.startsWith("image/") && !download) {
    const kind: DerivativeKind | null =
      variant === "thumbnail"
        ? size === "md"
          ? "t"
          : "s"
        : size === "lg" || size === "md"
          ? "d"
          : null;
    if (kind) {
      return await serveDerivative({
        request,
        kind,
        mediaItem,
      });
    }
  }
  let s3Key = mediaItem.s3Key;
  let filename = contentDispositionFilename(mediaItem.filename);
  if (variant === "thumbnail") {
    const baseName =
      filename.substring(0, filename.lastIndexOf(".")) || filename;
    filename = `thumbnail_${baseName}.jpg`;
    if (mediaItem.thumbnailS3Key) {
      s3Key = mediaItem.thumbnailS3Key;
    } else if (mediaItem.mimeType.startsWith("image/")) {
      s3Key = getThumbnailS3Key(mediaItem.id);
    }
  }
  // Original bytes (videos, downloads): hand the browser a short-lived signed
  // storage URL so large files never stream through this server. Seeking in a
  // video then goes straight to storage too.
  if (variant !== "thumbnail") {
    try {
      const url = await getSignedOriginalUrl(s3Key, {
        contentType: mediaItem.mimeType,
        disposition: download
          ? `attachment; filename="${filename}"`
          : `inline; filename="${filename}"`,
        expiresIn: 3600,
      });
      return NextResponse.redirect(url, {
        status: 307,
        headers: {
          "Cache-Control": "private, no-store",
          "CDN-Cache-Control": "no-store",
        },
      });
    } catch (error) {
      logger.error(
        { mediaId, error },
        "could not sign original URL; proxying instead",
      );
    }
  }
  let s3Response: GetObjectCommandOutput;
  let responseBody: BodyInit | ReadableStream;
  try {
    if (!mediaItem.thumbnailS3Key && variant === "thumbnail") {
      await db
        .update(media)
        .set({ thumbnailS3Key: s3Key })
        .where(eq(media.id, mediaItem.id));
    }
    s3Response = await fetchMediaObject(s3Key, request, requestRange);
    responseBody = s3Response.Body as ReadableStream;
  } catch (error: any) {
    if (error?.$metadata?.httpStatusCode === 304) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          "Cache-Control": mediaCachePolicy(
            mediaItem.event.visibility,
            mediaItem.blurStatus,
          ),
          "CDN-Cache-Control": "no-store",
        },
      });
    }
    logger.error(`Failed to fetch from S3:`, error);
    return new NextResponse("Failed to fetch media", { status: 502 });
  }
  const headers = new Headers();
  headers.set(
    "Content-Type",
    s3Response.ContentType ||
      (variant === "thumbnail" ? "image/jpeg" : mediaItem.mimeType),
  );
  headers.set("X-Content-Type-Options", "nosniff");
  if (s3Response.ContentLength) {
    headers.set("Content-Length", String(s3Response.ContentLength));
  }
  if (s3Response.ETag) {
    headers.set("ETag", s3Response.ETag);
  }
  if (s3Response.LastModified) {
    headers.set("Last-Modified", s3Response.LastModified.toUTCString());
  }
  if (s3Response.AcceptRanges) {
    headers.set("Accept-Ranges", s3Response.AcceptRanges);
  }
  if (s3Response.ContentRange) {
    headers.set("Content-Range", s3Response.ContentRange);
  }
  const isPartialContent = Boolean(s3Response.ContentRange);
  if (isPartialContent) {
    headers.set("Cache-Control", "private, no-store");
    headers.set("CDN-Cache-Control", "no-store");
  } else {
    const cache = mediaCachePolicy(
      mediaItem.event.visibility,
      mediaItem.blurStatus,
    );
    headers.set("Cache-Control", cache);
    headers.set(
      "CDN-Cache-Control",
      cache.startsWith("public") ? cache : "no-store",
    );
  }
  if (download) {
    headers.set("Content-Disposition", `attachment; filename="${filename}"`);
  } else {
    headers.set("Content-Disposition", `inline; filename="${filename}"`);
  }
  return new NextResponse(responseBody, {
    status: s3Response.ContentRange ? 206 : 200,
    headers,
  });
}
