import { eq, sql } from "drizzle-orm";
import { isSupportedImage } from "@/lib/media-files";
import { parseMediaSize, verifyMediaAccess } from "@/lib/media-urls";
import { contentDispositionFilename } from "@/lib/safe-filename";
import { isUuid } from "@/lib/uuid";
import {
  canManageEvent,
  canViewEvent,
  eventAccess,
} from "@/server/auth/permissions";
import { inBackground } from "@/server/background";
import { db } from "@/server/db";
import { media } from "@/server/db/schema";
import { ensure, fail } from "@/server/errors";
import { publicRoute } from "@/server/http";
import { logger } from "@/server/logger";
import { isPubliclyCacheable } from "@/server/media/cache-policy";
import {
  ensureDerivative,
  isKnownDerivative,
} from "@/server/media/derivatives";
import { blurTag, derivativeKey, posterKey } from "@/server/media/keys";
import { proxyFromStorage, redirectToStorage } from "@/server/media/respond";
import {
  getObject,
  readBody,
  signDerivative,
  signDownload,
  signUpload,
} from "@/server/media/storage";
import { isMissingObject } from "@/server/media/storage-errors";
import { readCached, writeCached } from "@/server/media/thumbnail-cache";

type Params = { mediaId: string; variant?: string[] };

const MAX_CACHED_BYTES = 512 * 1024;
const BROWSER_IMAGE = /^image\/(jpeg|png|webp|gif|avif)$/;

async function findMedia(mediaId: string) {
  ensure(isUuid(mediaId), "Media not found", 404);
  const item = await db.query.media.findFirst({
    where: eq(media.id, mediaId),
    columns: {
      id: true,
      mimeType: true,
      filename: true,
      s3Key: true,
      thumbnailS3Key: true,
      blurStatus: true,
      uploadedById: true,
    },
    extras: {
      /** Set once an upload has stored both grid sizes. */
      gridKey: sql<string | null>`${media.metadata}->>'gridDerivativesKey'`.as(
        "grid_key",
      ),
    },
    with: { event: { columns: eventAccess } },
  });
  ensure(item, "Media not found", 404);
  ensure(
    item.blurStatus !== "pending",
    "This photo is currently under review. Come back later.",
    423,
  );
  return item;
}
type Item = Awaited<ReturnType<typeof findMedia>>;

/**
 * The generated sizes of a photo. They live in storage: this checks access,
 * makes one that's missing, and redirects to it. Public photos keep that
 * redirect for a minute, so a full page of them doesn't have to come past here
 * each time. The file behind it is gone the moment a photo is blurred.
 */
async function serveImage(
  request: Request & { nextUrl: URL },
  item: Item,
  kind: "s" | "t" | "d",
) {
  const search = request.nextUrl.searchParams;
  const tag = blurTag(item.blurStatus);
  const key = derivativeKey(item.id, tag, kind);
  const shared = isPubliclyCacheable(item.event.visibility, item.blurStatus);
  // The browser couldn't load it before, so don't trust what we remember.
  const retry = search.has("r");
  const isGrid = kind !== "d";

  const make = (missing = false) =>
    ensureDerivative({
      mediaId: item.id,
      tag,
      kind,
      missing,
      recheck: retry,
      source:
        kind === "s"
          ? () =>
              ensureDerivative({
                mediaId: item.id,
                tag,
                kind: "t",
                source: item.s3Key,
              })
          : item.s3Key,
    });
  const read = () =>
    getObject(key, { signal: request.signal }).catch(async (error) => {
      if (!isMissingObject(error)) throw error;
      await make(true);
      return getObject(key, { signal: request.signal });
    });

  // Drawing on a canvas needs the bytes from here: after a redirect they belong
  // to another site, which may say no.
  if (search.get("direct") === "1") {
    const { Body } = await read();
    return new Response(Body as ReadableStream, {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "private, no-store",
      },
    });
  }

  const vary = { Vary: "X-Vercel-IP-Country" };
  // From Germany our own cache beats storage. Elsewhere it's the other way.
  const isNearby = request.headers.get("x-vercel-ip-country") === "DE";
  if (isGrid && shared && isNearby) {
    const cacheKey = `${key}:${item.s3Key}`;
    const headers = {
      ...vary,
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, max-age=60",
    };
    const cached = retry ? null : await readCached(cacheKey);
    if (cached) return new Response(Buffer.from(cached, "base64"), { headers });
    const bytes = await readBody((await read()).Body, 8 * 1024 * 1024);
    if (bytes.length <= MAX_CACHED_BYTES) {
      inBackground("Caching a thumbnail", () =>
        writeCached(cacheKey, bytes.toString("base64")),
      );
    }
    return new Response(new Uint8Array(bytes), { headers });
  }

  const gridKey = derivativeKey(item.id, tag, "t");
  const isReady =
    isKnownDerivative(key) ||
    (isGrid &&
      item.thumbnailS3Key === gridKey &&
      (kind === "t" || item.gridKey === gridKey));
  if (retry || !isReady) await make();
  const response = redirectToStorage(
    await signDerivative(key),
    shared ? "public, max-age=60" : undefined,
  );
  if (isGrid && shared) response.headers.set("Vary", vary.Vary);
  return response;
}

const dispositionOf = (item: Item, type: "inline" | "attachment") =>
  `${type}; filename="${contentDispositionFilename(item.filename)}"`;

export const GET = publicRoute<Params>(
  "Serving a photo",
  async ({ request, params, viewer }) => {
    const { mediaId, variant: [variant] = [] } = params;
    ensure(!variant || variant === "thumbnail", "Not found", 404);
    const search = request.nextUrl.searchParams;
    const size = parseMediaSize(search.get("size"));
    const item = await findMedia(mediaId);
    ensure(
      verifyMediaAccess(
        mediaId,
        variant ? "thumbnail" : "original",
        size,
        search.get("sig"),
      ) || (await canViewEvent(viewer, item.event)),
      "Unauthorized",
      401,
    );
    const isImage = item.mimeType.startsWith("image/");
    ensure(
      !isImage || isSupportedImage(item.mimeType),
      "Unsupported image format",
      415,
    );

    if (variant && !isImage) {
      ensure(item.thumbnailS3Key, "Thumbnail not available", 404);
      const shared = isPubliclyCacheable(
        item.event.visibility,
        item.blurStatus,
      );
      return proxyFromStorage(request, item.thumbnailS3Key, {
        "Content-Type": "image/jpeg",
        "Cache-Control": shared
          ? "public, max-age=300, stale-while-revalidate=60"
          : "private, no-store",
      });
    }

    const wantsFile = search.get("download") === "true";
    const kind = variant
      ? size === "md"
        ? "t"
        : "s"
      : size === "md" || size === "lg"
        ? "d"
        : null;
    if (isImage && kind && !wantsFile) {
      try {
        return await serveImage(request, item, kind);
      } catch (error) {
        logger.error(`The ${kind} size of ${mediaId} is unavailable`, error);
        // The photo itself is better than nothing, if browsers can show it.
        if (kind !== "d" || !BROWSER_IMAGE.test(item.mimeType)) {
          return Response.json(
            { error: "Image temporarily unavailable" },
            {
              status: 503,
              headers: { "Cache-Control": "no-store", "Retry-After": "2" },
            },
          );
        }
      }
    }

    // Videos and downloads go straight from storage, seeking included.
    return redirectToStorage(
      await signDownload(item.s3Key, {
        contentType: item.mimeType,
        disposition: dispositionOf(item, wantsFile ? "attachment" : "inline"),
      }),
    );
  },
);

/** Where a browser can put the picture it took from a video. */
export const POST = publicRoute<Params>(
  "Preparing a video picture",
  async ({ params, viewer }) => {
    const item = await findMedia(params.mediaId);
    if (!item.mimeType.startsWith("video/")) fail("That's not a video", 415);
    // Seeing a video isn't enough to choose its picture.
    ensure(
      viewer &&
        !viewer.isBanned &&
        (viewer.id === item.uploadedById || canManageEvent(viewer, item.event)),
      "Unauthorized",
      401,
    );
    return {
      uploadUrl: item.thumbnailS3Key
        ? null
        : await signUpload(posterKey(item.id), "image/jpeg", 300),
    };
  },
);
