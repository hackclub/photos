import { and, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { OG_PAGES, type OgPage } from "@/lib/og-pages";
import { getUserDisplayName } from "@/lib/user-display";
import { db } from "@/server/db";
import {
  events,
  facePrivacyPreferences,
  media,
  series,
  shareLinks,
  users,
} from "@/server/db/schema";
import { logger } from "@/server/logger";
import {
  type DerivativeKind,
  derivativeKey,
  ensureDerivative,
  readObject,
} from "@/server/media/derivatives";
import { createSharp } from "@/server/media/image-processing";
import { getDerivativeSourceTag } from "@/server/media/thumbnail";
import {
  brandScene,
  type OgImage,
  type OgScene,
  renderOg,
} from "@/server/og/cards";

export const runtime = "nodejs";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_TILE_BYTES = 1_200_000;
const STEP_TIMEOUT_MS = 6000;

type MediaRow = {
  id: string;
  s3Key: string;
  blurStatus: string | null;
  filename: string;
  caption: string | null;
  mimeType: string;
  thumbnailS3Key: string | null;
};

const SAFE_MEDIA = and(
  sql`${media.mimeType} LIKE 'image/%'`,
  or(isNull(media.blurStatus), ne(media.blurStatus, "pending")),
);
const SORT_DATE = sql`coalesce(${media.takenAt}, ${media.uploadedAt})`;

function withTimeout<T>(promise: Promise<T>, ms = STEP_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error("og step timed out")), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

async function toImage(jpeg: Buffer): Promise<OgImage> {
  const { width, height } = await createSharp(jpeg).metadata();
  return {
    src: `data:image/jpeg;base64,${jpeg.toString("base64")}`,
    aspect: width && height ? width / height : 1.5,
  };
}

/** Reads (generating if needed) a derivative and returns it ready to draw. */
async function loadImage(
  row: MediaRow,
  kind: DerivativeKind,
): Promise<OgImage | null> {
  try {
    const tag = getDerivativeSourceTag(row.blurStatus);
    const key = await withTimeout(
      ensureDerivative({
        mediaId: row.id,
        sourceKey: row.s3Key,
        tag,
        kind,
      }),
      10_000,
    ).catch(() => derivativeKey(row.id, tag, kind));
    let buf = await withTimeout(readObject(key));
    if (buf.length > MAX_TILE_BYTES) {
      buf = await createSharp(buf, { failOn: "none" })
        .resize({ width: 1280, height: 720, fit: "inside" })
        .jpeg({ quality: 76 })
        .toBuffer();
    }
    return await toImage(buf);
  } catch (error) {
    logger.warn({ mediaId: row.id, error }, "og image load failed");
    return null;
  }
}

async function loadImages(rows: MediaRow[], kind: DerivativeKind) {
  const loaded = await Promise.all(rows.map((row) => loadImage(row, kind)));
  return loaded.filter((x): x is OgImage => !!x);
}

const mediaColumns = {
  id: media.id,
  s3Key: media.s3Key,
  blurStatus: media.blurStatus,
  filename: media.filename,
  caption: media.caption,
  mimeType: media.mimeType,
  thumbnailS3Key: media.thumbnailS3Key,
};

async function recentPublic(
  scope: ReturnType<typeof and> | undefined,
  limit: number,
): Promise<MediaRow[]> {
  return await db
    .select(mediaColumns)
    .from(media)
    .innerJoin(events, eq(events.id, media.eventId))
    .where(and(eq(events.visibility, "public"), SAFE_MEDIA, scope))
    .orderBy(desc(SORT_DATE))
    .limit(limit);
}

function formatDate(date: Date | null | undefined) {
  if (!date) return undefined;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

const GATED: OgScene = {
  kind: "locked",
  title: "Just for members",
  subtitle: "Sign in to see it.",
};

async function sceneDefault(): Promise<OgScene> {
  const rows = await recentPublic(undefined, 6);
  const images = await loadImages(rows, "t");
  return brandScene({ images });
}

async function sceneEvent(slug: string): Promise<OgScene> {
  const event = await db.query.events.findFirst({
    where: eq(events.slug, slug),
  });
  if (event?.visibility !== "public") return GATED;
  const rows = await recentPublic(eq(media.eventId, event.id), 4);
  const images = await loadImages(rows, "t");
  const place =
    event.location ||
    [event.locationCity, event.locationCountry].filter(Boolean).join(", ");
  const subtitle =
    [formatDate(event.eventDate), place].filter(Boolean).join(", ") ||
    undefined;
  return { kind: "pile", images, title: event.name, subtitle };
}

async function sceneSeries(slug: string): Promise<OgScene> {
  const folder = await db.query.series.findFirst({
    where: eq(series.slug, slug),
  });
  if (folder?.visibility !== "public") return GATED;
  const albums = await db
    .select({ id: events.id })
    .from(events)
    .where(
      and(eq(events.seriesId, folder.id), eq(events.visibility, "public")),
    );
  const ids = albums.map((a) => a.id);
  const rows = ids.length
    ? await recentPublic(inArray(media.eventId, ids), 4)
    : [];
  const images = await loadImages(rows, "t");
  const n = albums.length;
  return {
    kind: "pile",
    images,
    title: folder.name,
    subtitle: `${n} ${n === 1 ? "album" : "albums"}`,
  };
}

async function scenePhoto(id: string): Promise<OgScene> {
  if (!UUID_RE.test(id)) return GATED;
  const [row] = await db
    .select({
      ...mediaColumns,
      takenAt: media.takenAt,
      uploadedAt: media.uploadedAt,
      eventName: events.name,
      eventVisibility: events.visibility,
    })
    .from(media)
    .innerJoin(events, eq(events.id, media.eventId))
    .where(
      and(
        eq(media.id, id),
        or(isNull(media.blurStatus), ne(media.blurStatus, "pending")),
      ),
    )
    .limit(1);
  if (!row) return GATED;
  if (row.eventVisibility !== "public") {
    return {
      kind: "locked",
      title: "Private photo",
      subtitle: "Sign in to see it.",
    };
  }
  const image = await loadMediaPreview(row);
  const date = formatDate(row.takenAt ?? row.uploadedAt);
  const caption = row.caption?.trim();
  const details = {
    title: caption || row.eventName,
    subtitle: [caption ? row.eventName : null, date].filter(Boolean).join(", "),
  };
  if (!image) return brandScene(details);
  return {
    kind: "photo",
    image,
    ...details,
  };
}

async function loadMediaPreview(row: MediaRow): Promise<OgImage | null> {
  if (row.mimeType.startsWith("image/")) return loadImage(row, "d");
  if (!row.mimeType.startsWith("video/") || !row.thumbnailS3Key) return null;
  try {
    const poster = await withTimeout(readObject(row.thumbnailS3Key));
    const image = await createSharp(poster)
      .resize({
        width: 1200,
        height: 630,
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({ quality: 76 })
      .toBuffer();
    return await toImage(image);
  } catch {
    return null;
  }
}

async function sceneShare(token: string): Promise<OgScene> {
  // Query directly: a crawler requesting its card must not increment share views.
  const link = await db.query.shareLinks.findFirst({
    where: and(eq(shareLinks.token, token), eq(shareLinks.isRevoked, false)),
    with: {
      media: {
        with: { event: { columns: { name: true, allowPublicSharing: true } } },
      },
      createdBy: {
        columns: { preferredName: true, handle: true, slackId: true },
      },
    },
  });
  if (
    !link ||
    link.media.blurStatus === "pending" ||
    link.media.event.allowPublicSharing === false
  )
    return GATED;
  const image = await loadMediaPreview(link.media);
  const details = {
    title: link.media.caption?.trim() || link.media.event.name,
    subtitle: `${getUserDisplayName(link.createdBy)} sent you this`,
  };
  return image ? { kind: "photo", image, ...details } : brandScene(details);
}

async function sceneUser(idOrHandle: string): Promise<OgScene> {
  const user = await db.query.users.findFirst({
    where: and(
      UUID_RE.test(idOrHandle)
        ? eq(users.id, idOrHandle)
        : eq(users.handle, idOrHandle),
      eq(users.isBanned, false),
      sql`${users.deletedAt} IS NULL`,
    ),
    columns: {
      id: true,
      handle: true,
      preferredName: true,
      slackId: true,
      bio: true,
    },
  });
  if (!user) return brandScene();
  const privacy = await db.query.facePrivacyPreferences.findFirst({
    where: eq(facePrivacyPreferences.userId, user.id),
    columns: { hideProfile: true },
  });
  if (privacy?.hideProfile) return GATED;
  const rows = await recentPublic(eq(media.uploadedById, user.id), 6);
  const images = await loadImages(rows, "t");
  return brandScene({
    title: getUserDisplayName(user),
    subtitle: user.bio || (user.handle ? `@${user.handle}` : ""),
    images,
  });
}

function parseRoute(request: Request) {
  const url = new URL(request.url);
  const parts = url.pathname.split("/").filter(Boolean);
  const ogIndex = parts.findIndex((p) => p === "og" || p === "og.png");
  const clean = (v?: string | null) =>
    v ? decodeURIComponent(v).replace(/\.png$/, "") : undefined;
  const type =
    clean(ogIndex >= 0 ? parts[ogIndex + 1] : undefined) ||
    url.searchParams.get("type") ||
    undefined;
  const id =
    clean(ogIndex >= 0 ? parts[ogIndex + 2] : undefined) ||
    url.searchParams.get("id") ||
    undefined;
  return { type, id };
}

async function buildScene(type?: string, id?: string): Promise<OgScene> {
  if (!type) return await sceneDefault();
  if (type === "share" && id) return await sceneShare(id);
  if (type === "photo" && id) return await scenePhoto(id);
  if (type === "event" && id) return await sceneEvent(id);
  if (type === "series" && id) return await sceneSeries(id);
  if (type === "user" && id) return await sceneUser(id);
  if (Object.hasOwn(OG_PAGES, type)) {
    const page = OG_PAGES[type as OgPage];
    if (type === "private") return GATED;
    const images =
      type !== "admin"
        ? await loadImages(await recentPublic(undefined, 6), "t")
        : undefined;
    return brandScene({
      title: page.title,
      subtitle: page.description,
      images,
    });
  }
  return brandScene();
}

export async function GET(request: Request) {
  const { type, id } = parseRoute(request);
  try {
    const scene = await buildScene(type, id);
    const isGate = scene === GATED;
    return await renderOg(scene, {
      cache: type === "share" ? "private" : isGate ? "short" : "success",
    });
  } catch (error) {
    logger.error(
      { type, id: type === "share" ? "[redacted]" : id, error },
      "og image failed",
    );
    try {
      return await renderOg(brandScene(), {
        cache: type === "share" ? "private" : "short",
      });
    } catch {
      return new Response(null, { status: 204 });
    }
  }
}
