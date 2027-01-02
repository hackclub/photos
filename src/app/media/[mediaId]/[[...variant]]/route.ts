import {
  GetObjectCommand,
  type GetObjectCommandOutput,
} from "@aws-sdk/client-s3";
import { eq } from "drizzle-orm";
import { after, type NextRequest, NextResponse } from "next/server";
import {
  type MediaVariant,
  parseMediaImageFormat,
  parseMediaImageSize,
  verifyMediaAccess,
} from "@/lib/media-urls";
import { contentDispositionFilename } from "@/lib/safe-filename";
import { getUserContext } from "@/server/auth/api-key";
import { can } from "@/server/auth/policy";
import { db } from "@/server/db";
import { media } from "@/server/db/schema";
import { logger } from "@/server/logger";
import { mediaCachePolicy } from "@/server/media/cache-policy";
import {
  type DerivativeKind,
  derivativeKey,
  ensureDerivative,
  isKnownDerivative,
} from "@/server/media/derivatives";
import {
  getSignedDerivativeUrl,
  getSignedOriginalUrl,
  getSignedUploadUrl,
  S3_BUCKET_NAME,
  s3Client,
} from "@/server/media/storage";
import { isMissingObject } from "@/server/media/storage-errors";
import {
  getDerivativeSourceTag,
  getThumbnailS3Key,
} from "@/server/media/thumbnail";
import {
  cacheThumbnail,
  getCachedThumbnail,
  thumbnailCacheKey,
} from "@/server/media/thumbnail-cache";
import { collectMediaTiming, timeMediaStep } from "@/server/media/timing";
import { ALLOWED_IMAGE_TYPES } from "@/server/media/validation";

async function fetchMediaObject(
  key: string,
  request: NextRequest,
  range?: string,
) {
  return timeMediaStep("storage_get_headers", () =>
    s3Client.send(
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
    ),
  );
}

async function isAllowedToViewMedia(mediaItem: {
  id: string;
  eventId?: string | null;
  event?: { visibility: string };
}) {
  if (mediaItem.event?.visibility === "public") {
    return true;
  }
  const { user } = await getUserContext();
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
const MAX_CACHED_THUMBNAIL_BYTES = 512 * 1024;
const DIRECT_IMAGE_HEADERS = {
  "Content-Type": "image/jpeg",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "private, no-store",
  "CDN-Cache-Control": "no-store",
};
const CACHED_THUMBNAIL_HEADERS = {
  ...DIRECT_IMAGE_HEADERS,
  // Keep normal browser reuse while the shared cache stays behind the live
  // media row and access check.
  "Cache-Control": "private, max-age=60",
  Vary: "X-Vercel-IP-Country",
};

// Image thumbnails and the lightbox size. The bytes live in storage. This
// route only checks access, builds a missing size, and redirects. Public photos
// keep that redirect for a minute, so a full page of them doesn't have to come
// past here each time. The signed URL is good for at least two, and the file
// behind it is gone the moment a photo is blurred or deleted.
//
// `direct` sends the bytes from here instead. Drawing a photo on a canvas needs
// that: after a redirect it belongs to another site, and storage may say no.
async function serveDerivative({
  direct,
  request,
  kind,
  mediaItem,
}: {
  direct: boolean;
  request: NextRequest;
  kind: DerivativeKind;
  mediaItem: {
    id: string;
    mimeType: string;
    s3Key: string;
    blurStatus: string | null;
    thumbnailS3Key: string | null;
    gridDerivativesKey: string | null;
    event: { visibility: string };
  };
}) {
  const tag = getDerivativeSourceTag(mediaItem.blurStatus);
  const key = derivativeKey(mediaItem.id, tag, kind);
  const search = request.nextUrl.searchParams;
  const diagnostic = search.get("_timing") === "1";
  const delivery = diagnostic ? search.get("_delivery") : null;
  const retry = search.has("r");
  const grid = kind === "s" || kind === "t";
  const shared =
    mediaItem.event.visibility === "public" &&
    mediaItem.blurStatus !== "approved";
  const cacheKey = thumbnailCacheKey(key, mediaItem.s3Key);
  const bytesCacheKey = `${cacheKey}:bytes`;
  // Frankfurt benefited on both cache hits and misses. Elsewhere the
  // browser's direct storage connection can be faster than the proxy.
  const useRegionalCache = diagnostic
    ? delivery === "cache"
    : request.headers.get("x-vercel-ip-country") === "DE";
  const serveCachedBytes = useRegionalCache && grid && shared && !direct;
  const directHeaders = serveCachedBytes
    ? CACHED_THUMBNAIL_HEADERS
    : DIRECT_IMAGE_HEADERS;
  const ensure = (missing = false) =>
    timeMediaStep("derivative", () =>
      ensureDerivative({
        mediaId: mediaItem.id,
        sourceKey:
          kind === "s"
            ? () =>
                ensureDerivative({
                  mediaId: mediaItem.id,
                  sourceKey: mediaItem.s3Key,
                  tag,
                  kind: "t",
                })
            : mediaItem.s3Key,
        tag,
        kind,
        missing,
        recheck: retry,
      }),
    );
  const redirect = async () => {
    const url = await timeMediaStep("sign_url", () =>
      getSignedDerivativeUrl(key),
    );
    return NextResponse.redirect(url, {
      status: 307,
      headers: {
        "Cache-Control": shared ? "public, max-age=60" : "private, no-store",
        "CDN-Cache-Control": shared ? "public, max-age=60" : "no-store",
        "Referrer-Policy": "no-referrer",
        ...(grid && shared ? { Vary: "X-Vercel-IP-Country" } : {}),
      },
    });
  };
  try {
    if (serveCachedBytes || (direct && delivery !== "legacy")) {
      if (serveCachedBytes && !retry) {
        const cached = await getCachedThumbnail(bytesCacheKey);
        if (typeof cached === "string") {
          return new NextResponse(Buffer.from(cached, "base64"), {
            headers: directHeaders,
          });
        }
      }

      let file: GetObjectCommandOutput;
      try {
        file = await fetchMediaObject(key, request);
      } catch (error) {
        if (!isMissingObject(error)) throw error;
        // GET already proved the derivative missing; don't ask storage again.
        await ensure(true);
        file = await fetchMediaObject(key, request);
      }
      const body = file.Body;
      if (
        serveCachedBytes &&
        file.ContentLength &&
        file.ContentLength <= MAX_CACHED_THUMBNAIL_BYTES &&
        body
      ) {
        const bytes = await timeMediaStep("thumbnail_buffer", () =>
          body.transformToByteArray(),
        );
        const buffer = Buffer.from(bytes);
        after(() => cacheThumbnail(bytesCacheKey, buffer.toString("base64")));
        return new NextResponse(buffer, { headers: directHeaders });
      }
      return new NextResponse(file.Body as ReadableStream, {
        headers: directHeaders,
      });
    }

    if (grid && !retry && delivery !== "legacy") {
      const mediumKey = derivativeKey(mediaItem.id, tag, "t");
      const ready =
        mediaItem.thumbnailS3Key === mediumKey &&
        (kind === "t" || mediaItem.gridDerivativesKey === mediumKey);
      if (
        ready ||
        isKnownDerivative(key) ||
        (await getCachedThumbnail(cacheKey)) !== null
      ) {
        return await redirect();
      }
    }

    await ensure();
    if (direct) {
      const file = await fetchMediaObject(key, request);
      return new NextResponse(file.Body as ReadableStream, {
        headers: DIRECT_IMAGE_HEADERS,
      });
    }
    if (grid && !retry && delivery !== "legacy") {
      after(() => cacheThumbnail(cacheKey, true));
    }
    return await redirect();
  } catch (error) {
    logger.error(
      { mediaId: mediaItem.id, kind, error },
      "derivative unavailable; falling back to original",
    );
  }
  // Last resort: the browser fetches the current file from storage. After a
  // blur, that key is already the blurred photo.
  if (kind === "d" && BROWSER_SAFE_IMAGE_TYPES.has(mediaItem.mimeType)) {
    try {
      const url = await getSignedOriginalUrl(mediaItem.s3Key, {
        contentType: mediaItem.mimeType,
        disposition: "inline",
        expiresIn: 120,
        cacheControl: "private, max-age=120",
      });
      return NextResponse.redirect(url, {
        status: 307,
        headers: {
          "Cache-Control": "private, no-store",
          "CDN-Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
        },
      });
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
  // Seeing a video isn't enough to choose its picture.
  const { user } = await getUserContext();
  if (
    !user ||
    (user.id !== mediaItem.uploadedById &&
      !(await can(user, "manage", "event", mediaItem.eventId)))
  ) {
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
  context: Parameters<typeof getMedia>[1],
) {
  if (request.nextUrl.searchParams.get("_timing") !== "1") {
    return getMedia(request, context);
  }

  let publicMedia = false;
  const { result, header } = await collectMediaTiming(() =>
    getMedia(request, context, () => {
      publicMedia = true;
    }),
  );
  // Only public media responses may expose dependency timings. Keep these
  // diagnostic requests out of shared caches; the regular URL is unaffected.
  if (publicMedia) {
    result.headers.set("Server-Timing", header);
    result.headers.set("Cache-Control", "private, no-store");
    result.headers.set("CDN-Cache-Control", "no-store");
  }
  return result;
}

async function getMedia(
  request: NextRequest,
  {
    params,
  }: {
    params: Promise<{
      mediaId: string;
      variant?: string[];
    }>;
  },
  exposeTiming?: () => void,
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
  const mediaItem = await timeMediaStep("media_db", () =>
    db.query.media.findFirst({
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
      extras: (row, { sql }) => ({
        gridDerivativesKey: sql<
          string | null
        >`${row.metadata}->>'gridDerivativesKey'`.as("grid_derivatives_key"),
      }),
      with: {
        event: {
          columns: {
            visibility: true,
          },
        },
      },
    }),
  );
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
    signatureValid ||
    (await timeMediaStep("access", () => isAllowedToViewMedia(mediaItem)));
  if (!isAllowed) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  if (
    mediaCachePolicy(
      mediaItem.event.visibility,
      mediaItem.blurStatus,
    ).startsWith("public")
  ) {
    exposeTiming?.();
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
        direct: request.nextUrl.searchParams.get("direct") === "1",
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
      const url = await timeMediaStep("sign_url", () =>
        getSignedOriginalUrl(s3Key, {
          contentType: mediaItem.mimeType,
          disposition: download
            ? `attachment; filename="${filename}"`
            : `inline; filename="${filename}"`,
          expiresIn: 3600,
        }),
      );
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
  // Never the type storage has: whoever uploaded the file picked that one.
  headers.set(
    "Content-Type",
    variant === "thumbnail" ? "image/jpeg" : mediaItem.mimeType,
  );
  headers.set("Content-Security-Policy", "sandbox");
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
