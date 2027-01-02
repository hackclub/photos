import "server-only";
import { and, count, desc, eq, isNull, like, type SQL, sql } from "drizzle-orm";
import { placeOf } from "@/features/albums/queries";
import { notUnderReview } from "@/features/gallery/queries";
import { getSharedMedia } from "@/features/lightbox/queries";
import { OG_PAGES, type OgPage } from "@/lib/og-pages";
import { getUserDisplayName, publicUserColumns } from "@/lib/user-display";
import { isUuid } from "@/lib/uuid";
import { db } from "@/server/db";
import { events, media, series, users } from "@/server/db/schema";
import { logger } from "@/server/logger";
import { ensureDerivative, readImage } from "@/server/media/derivatives";
import { openImage } from "@/server/media/images";
import { blurTag } from "@/server/media/keys";
import { brandScene, type OgImage, type OgScene } from "./cards";

const TIMEOUT_MS = 10_000;

type Photo = Pick<
  typeof media.$inferSelect,
  "id" | "s3Key" | "blurStatus" | "mimeType" | "thumbnailS3Key"
>;

const LOCKED: OgScene = {
  kind: "locked",
  title: "Just for members",
  subtitle: "Sign in to see it.",
};

const withTimeout = <T>(work: Promise<T>) =>
  Promise.race([
    work,
    new Promise<never>((_, reject) =>
      setTimeout(reject, TIMEOUT_MS, new Error("Took too long")),
    ),
  ]);

/** Small enough to draw. Null when there's nothing to show. */
async function loadImage(
  photo: Photo,
  kind: "t" | "d",
): Promise<OgImage | null> {
  const isImage = photo.mimeType.startsWith("image/");
  if (!isImage && !photo.thumbnailS3Key) return null;
  try {
    return await withTimeout(
      (async () => {
        const key = isImage
          ? await ensureDerivative({
              mediaId: photo.id,
              tag: blurTag(photo.blurStatus),
              kind,
              source: photo.s3Key,
            })
          : (photo.thumbnailS3Key ?? "");
        const { data, info } = await openImage(await readImage(key))
          .resize(1280, 720, { fit: "inside", withoutEnlargement: true })
          .jpeg({ quality: 76 })
          .toBuffer({ resolveWithObject: true });
        return {
          src: `data:image/jpeg;base64,${data.toString("base64")}`,
          aspect: info.width / info.height,
        };
      })(),
    );
  } catch (error) {
    logger.warn(`A preview can't show ${photo.id}`, error);
    return null;
  }
}

/** The newest public photos. Previews are for everyone, signed in or not. */
async function newest(limit: number, where?: SQL) {
  const rows = await db
    .select({
      id: media.id,
      s3Key: media.s3Key,
      blurStatus: media.blurStatus,
      mimeType: media.mimeType,
      thumbnailS3Key: media.thumbnailS3Key,
    })
    .from(media)
    .innerJoin(events, eq(events.id, media.eventId))
    .where(
      and(
        eq(events.visibility, "public"),
        like(media.mimeType, "image/%"),
        notUnderReview,
        where,
      ),
    )
    .orderBy(desc(sql`coalesce(${media.takenAt}, ${media.uploadedAt})`))
    .limit(limit);
  const images = await Promise.all(rows.map((row) => loadImage(row, "t")));
  return images.filter((image) => image !== null);
}

const formatDate = (date: Date) =>
  date.toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" });

const join = (...parts: (string | null | undefined)[]) =>
  parts.filter(Boolean).join(", ");

async function photoScene(photo: Photo, title: string, subtitle: string) {
  const image = await loadImage(photo, "d");
  return image
    ? ({ kind: "photo", image, title, subtitle } as const)
    : brandScene({ title, subtitle });
}

const scenes: Record<string, (id: string) => Promise<OgScene>> = {
  async event(slug) {
    const event = await db.query.events.findFirst({
      where: eq(events.slug, slug),
    });
    if (event?.visibility !== "public") return LOCKED;
    return {
      kind: "pile",
      images: await newest(4, eq(media.eventId, event.id)),
      title: event.name,
      subtitle:
        join(
          event.eventDate && formatDate(event.eventDate),
          event.location ?? placeOf(event),
        ) || undefined,
    };
  },

  async series(slug) {
    const folder = await db.query.series.findFirst({
      where: eq(series.slug, slug),
    });
    if (folder?.visibility !== "public") return LOCKED;
    const inside = and(
      eq(events.seriesId, folder.id),
      eq(events.visibility, "public"),
    );
    const [[albums], images] = await Promise.all([
      db.select({ count: count() }).from(events).where(inside),
      newest(4, inside),
    ]);
    return {
      kind: "pile",
      images,
      title: folder.name,
      subtitle: `${albums.count} ${albums.count === 1 ? "album" : "albums"}`,
    };
  },

  async photo(id) {
    const photo = isUuid(id)
      ? await db.query.media.findFirst({
          where: and(eq(media.id, id), notUnderReview),
          with: { event: { columns: { name: true, visibility: true } } },
        })
      : null;
    if (!photo) return LOCKED;
    if (photo.event.visibility !== "public") {
      return { ...LOCKED, title: "Private photo" };
    }
    const caption = photo.caption?.trim();
    return photoScene(
      photo,
      caption || photo.event.name,
      join(
        caption && photo.event.name,
        formatDate(photo.takenAt ?? photo.uploadedAt),
      ),
    );
  },

  async share(token) {
    const link = await getSharedMedia(token);
    if (!link) return LOCKED;
    return photoScene(
      link.media,
      link.media.caption?.trim() || link.media.event.name,
      `${link.createdBy.name} sent you this`,
    );
  },

  async user(name) {
    const user = await db.query.users.findFirst({
      where: and(
        isUuid(name) ? eq(users.id, name) : eq(users.handle, name),
        eq(users.isBanned, false),
        isNull(users.deletedAt),
      ),
      columns: { ...publicUserColumns, bio: true },
      with: { facePrivacyPreference: { columns: { hideProfile: true } } },
    });
    if (!user) return brandScene();
    if (user.facePrivacyPreference?.hideProfile) return LOCKED;
    return brandScene({
      title: getUserDisplayName(user),
      subtitle: user.bio || (user.handle ? `@${user.handle}` : ""),
      images: await newest(6, eq(media.uploadedById, user.id)),
    });
  },
};

const isPage = (type: string): type is OgPage => Object.hasOwn(OG_PAGES, type);

/** The preview of `/api/og/<type>/<id>.png`. Without a type, the front page. */
export async function buildScene(type?: string, id?: string): Promise<OgScene> {
  if (type === "private") return LOCKED;
  if (type && id && Object.hasOwn(scenes, type)) return scenes[type](id);
  if (type && !isPage(type)) return brandScene();
  if (type === "admin") {
    return brandScene({
      title: OG_PAGES.admin.title,
      subtitle: OG_PAGES.admin.description,
    });
  }
  const page = type && isPage(type) ? OG_PAGES[type] : null;
  return brandScene({
    title: page?.title,
    subtitle: page?.description,
    images: await newest(6),
  });
}
