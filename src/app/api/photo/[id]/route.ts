import { asc, eq } from "drizzle-orm";
import { getMediaExifData } from "@/features/gallery/media-actions";
import type { PhotoInfo } from "@/features/lightbox/lib/photo-info";
import { getMediaMentions } from "@/features/lightbox/mention-actions";
import {
  getMediaComments,
  getMediaLikes,
} from "@/features/lightbox/social-actions";
import { validCoordinates } from "@/lib/metadata-quality";
import { toPublicUser } from "@/lib/user-display";
import { getSession } from "@/server/auth/session";
import { db } from "@/server/db";
import { eventParticipants, media } from "@/server/db/schema";
import {
  formatAperture,
  formatExposureTime,
  formatFocalLength,
  formatISO,
} from "@/server/media/exif";

/** People from the album, so tagging is usually one tap. */
async function albumPeople(mediaId: string) {
  if (!(await getSession())) return [];
  const row = await db.query.media.findFirst({
    where: eq(media.id, mediaId),
    columns: { eventId: true },
  });
  if (!row) return [];
  const people = await db.query.eventParticipants.findMany({
    where: eq(eventParticipants.eventId, row.eventId),
    orderBy: [asc(eventParticipants.joinedAt)],
    limit: 24,
    with: {
      user: {
        columns: { id: true, handle: true, preferredName: true, slackId: true },
      },
    },
  });
  return people.map((person) => toPublicUser(person.user));
}

const num = (value: unknown) => (typeof value === "number" ? value : undefined);
const str = (value: unknown) =>
  typeof value === "string" ? value.trim() : undefined;

/**
 * Everything the viewer says about a photo, in one go. Server actions wait for
 * each other; this doesn't. Each part checks for itself what you may see.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const headers = { "Cache-Control": "private, no-store" };
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return Response.json({ error: "Not found" }, { status: 404, headers });
  }
  const likes = getMediaLikes(id);
  if (new URL(request.url).searchParams.has("likes")) {
    const result = await likes;
    return Response.json(
      { liked: Boolean(result.hasLiked), likeCount: result.likeCount ?? 0 },
      { status: result.success ? 200 : 403, headers },
    );
  }
  const [details, people, comments, like] = await Promise.all([
    getMediaExifData(id),
    getMediaMentions(id),
    getMediaComments(id),
    likes,
  ]);
  if (!details.success || !comments.success) {
    return Response.json({ error: "Not found" }, { status: 404, headers });
  }
  const exif = details.exifData ?? {};
  const make = str(exif.Make ?? exif.make);
  const model = str(exif.Model ?? exif.model);
  const placed = validCoordinates(exif.gpsLatitude, exif.gpsLongitude);
  const info: PhotoInfo = {
    liked: Boolean(like.hasLiked),
    likeCount: like.likeCount ?? 0,
    // "Canon Canon EOS R6" says it twice.
    camera:
      make && model && !model.toLowerCase().startsWith(make.toLowerCase())
        ? `${make} ${model}`
        : model || make || null,
    lens: str(exif.LensModel ?? exif.lensModel) || null,
    settings: [
      {
        label: "Aperture",
        value: formatAperture(num(exif.FNumber ?? exif.fNumber)),
      },
      {
        label: "Shutter",
        value: formatExposureTime(num(exif.ExposureTime ?? exif.exposureTime)),
      },
      {
        label: "Zoom",
        value: formatFocalLength(num(exif.FocalLength ?? exif.focalLength)),
      },
      {
        label: "ISO",
        value: formatISO(num(exif.ISO ?? exif.iso)).replace(/^ISO\s*/i, ""),
      },
    ].filter((part) => part.value && part.value !== "N/A"),
    lat: placed ? (exif.gpsLatitude as number) : null,
    lng: placed ? (exif.gpsLongitude as number) : null,
    people: people.success ? (people.mentions ?? []) : [],
    suggestions: people.success ? (people.suggestions ?? []) : [],
    around: people.success ? await albumPeople(id) : [],
    comments: (comments.comments ?? []).map((comment) => ({
      id: comment.id,
      content: comment.content,
      createdAt: comment.createdAt.toISOString(),
      user: comment.user,
      likeCount: comment.likeCount,
      hasLiked: comment.hasLiked,
      replies: comment.replies.map((reply) => ({
        id: reply.id,
        content: reply.content,
        createdAt: reply.createdAt.toISOString(),
        user: reply.user,
        likeCount: reply.likeCount,
        hasLiked: reply.hasLiked,
        replies: [],
      })),
    })),
  };
  return Response.json(info, { headers });
}
