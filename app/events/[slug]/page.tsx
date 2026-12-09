import { and, count, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { getLibraryPage } from "@/app/actions/library";
import AlbumHeader from "@/components/photos/AlbumHeader";
import { getSession } from "@/lib/auth";
import { APP_URL } from "@/lib/constants";
import { db } from "@/lib/db";
import { eventParticipants, events, media } from "@/lib/db/schema";
import { pickAutoBanner } from "@/lib/media/auto-banner";
import { getAssetProxyUrl } from "@/lib/media/s3";
import { createOgMetadata, createPageOgMetadata } from "@/lib/metadata";
import { can, getUserContext } from "@/lib/policy";
import { toPublicUser } from "@/lib/user-display";

const MAX_EVENT_PAGE_PARTICIPANTS = 500;

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{
    slug: string;
  }>;
  searchParams: Promise<{
    photo?: string;
  }>;
}) {
  const { slug } = await params;
  const { photo } = await searchParams;
  const session = await getSession();
  const ctx = await getUserContext(session?.id);
  const event = await db.query.events.findFirst({
    where: eq(events.slug, slug),
  });
  if (!event || !(await can(ctx, "view", "event", event))) {
    return {
      title: "Event Not Found",
    };
  }
  if (event.visibility !== "public") return createPageOgMetadata("private");
  const title = `${event.name} | Hack Club Photos`;
  const description = event.description || `Photos from ${event.name}`;
  if (photo) {
    const photoMedia = await db.query.media.findFirst({
      where: eq(media.id, photo),
    });
    if (
      photoMedia?.eventId === event.id &&
      photoMedia.blurStatus !== "pending" &&
      (await can(ctx, "view", "media", photoMedia))
    ) {
      const imagePath = `/api/og/photo/${photoMedia.id}.png`;
      return createOgMetadata({
        title: `${photoMedia.caption || photoMedia.filename} | ${event.name}`,
        description,
        path: `/events/${slug}?photo=${photo}`,
        imagePath: new URL(imagePath, APP_URL).toString(),
        imageAlt: photoMedia.caption || photoMedia.filename,
      });
    }
  }
  return createOgMetadata({
    title,
    description,
    path: `/events/${slug}`,
    imagePath: new URL(
      `/api/og/event/${encodeURIComponent(slug)}.png`,
      APP_URL,
    ).toString(),
    imageAlt: event.name,
  });
}
export default async function EventPage({
  params,
  searchParams,
}: {
  params: Promise<{
    slug: string;
  }>;
  searchParams: Promise<{
    photo?: string;
  }>;
}) {
  const session = await getSession();
  const ctx = await getUserContext(session?.id);
  const { slug } = await params;
  const { photo: photoId } = await searchParams;
  const event = await db.query.events.findFirst({
    where: eq(events.slug, slug),
    with: { series: true },
  });
  if (!event || !(await can(ctx, "view", "event", event))) {
    notFound();
  }

  let isParticipant = false;
  let userPhotoCount = 0;
  let canEdit = false;
  if (session?.id) {
    canEdit = await can(ctx, "manage", "event", event);
    const participant = await db.query.eventParticipants.findFirst({
      where: and(
        eq(eventParticipants.userId, session.id),
        eq(eventParticipants.eventId, event.id),
      ),
    });
    isParticipant = !!participant;
    const [mine] = await db
      .select({ count: count() })
      .from(media)
      .where(
        and(eq(media.eventId, event.id), eq(media.uploadedById, session.id)),
      );
    userPhotoCount = mine?.count ?? 0;
  }

  const [participants, participantCount, photoCount, page] = await Promise.all([
    db.query.eventParticipants.findMany({
      where: eq(eventParticipants.eventId, event.id),
      limit: MAX_EVENT_PAGE_PARTICIPANTS,
      with: {
        user: {
          columns: {
            id: true,
            preferredName: true,
            handle: true,
            slackId: true,
          },
        },
      },
    }),
    db.$count(eventParticipants, eq(eventParticipants.eventId, event.id)),
    db.$count(media, eq(media.eventId, event.id)),
    getLibraryPage({ scope: { kind: "event", eventId: event.id } }),
  ]);

  return (
    <AlbumHeader
      event={{
        id: event.id,
        name: event.name,
        slug: event.slug,
        description: event.description,
        bannerUrl: event.bannerS3Key
          ? getAssetProxyUrl("event-banner", event.id)
          : await pickAutoBanner([event.id]),
        eventDate: event.eventDate ? event.eventDate.toISOString() : null,
        location:
          [event.locationCity, event.locationCountry]
            .filter(Boolean)
            .join(", ") || event.location,
        visibility: event.visibility,
        requiresInvite: event.requiresInvite,
        folder: event.series
          ? { name: event.series.name, slug: event.series.slug }
          : null,
      }}
      participants={participants.map((p) => ({
        user: toPublicUser(p.user),
        joinedAt: p.joinedAt.toISOString(),
      }))}
      participantCount={participantCount}
      photoCount={photoCount}
      signedIn={Boolean(session)}
      isParticipant={isParticipant}
      canEdit={canEdit}
      userPhotoCount={userPhotoCount}
      viewer={
        session ? { id: session.id, isAdmin: session.isGlobalAdmin } : null
      }
      initialItems={page.items}
      initialCursor={page.nextCursor}
      initialPhotoId={photoId}
    />
  );
}
