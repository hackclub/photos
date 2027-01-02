import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { getLibraryPage } from "@/features/gallery/actions";
import AlbumHeader from "@/features/albums/components/album-header";
import { getSession } from "@/server/auth/session";
import { APP_URL } from "@/lib/constants";
import { db } from "@/server/db";
import { eventParticipants, events, media } from "@/server/db/schema";
import { getAssetProxyUrl } from "@/server/media/storage";
import { createOgMetadata, createPageOgMetadata } from "@/lib/page-metadata";
import { photoOgMetadata } from "@/server/og/photo-metadata";
import { can, getUserContext } from "@/server/auth/policy";
import { toPublicUser } from "@/lib/user-display";

const MAX_EVENT_PAGE_PARTICIPANTS = 500;

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ photo?: string }>;
}) {
  const { slug } = await params;
  const { photo } = await searchParams;
  const event = await db.query.events.findFirst({
    where: eq(events.slug, slug),
  });
  if (!event) return { title: "Event Not Found" };
  if (event.visibility !== "public") return createPageOgMetadata("private");
  const description = event.description || `Photos from ${event.name}`;
  const photoMetadata = await photoOgMetadata({
    photoId: photo,
    path: `/events/${slug}?photo=${photo}`,
    context: event.name,
    description,
    accept: (item) => item.eventId === event.id,
  });
  if (photoMetadata) {
    return event.visibility === "public"
      ? photoMetadata
      : { ...photoMetadata, robots: { index: false, follow: false } };
  }
  const og = createOgMetadata({
    title: `${event.name} | Hack Club Photos`,
    description,
    path: `/events/${slug}`,
    imagePath: new URL(
      `/api/og/event/${encodeURIComponent(slug)}.png`,
      APP_URL,
    ).toString(),
    imageAlt: event.name,
  });
  return event.visibility === "public"
    ? og
    : { ...og, robots: { index: false, follow: false } };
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
  const [{ slug }, { photo: photoId }, session] = await Promise.all([
    params,
    searchParams,
    getSession(),
  ]);
  const [ctx, event] = await Promise.all([
    getUserContext(session?.id),
    db.query.events.findFirst({
      where: eq(events.slug, slug),
      with: { series: true },
    }),
  ]);
  if (!event || !(await can(ctx, "view", "event", event))) {
    notFound();
  }

  const [
    canEdit,
    participant,
    userPhotoCount,
    participants,
    participantCount,
    photoCount,
    page,
  ] = await Promise.all([
    session ? can(ctx, "manage", "event", event) : false,
    session
      ? db.query.eventParticipants.findFirst({
          where: and(
            eq(eventParticipants.userId, session.id),
            eq(eventParticipants.eventId, event.id),
          ),
        })
      : undefined,
    session
      ? db.$count(
          media,
          and(eq(media.eventId, event.id), eq(media.uploadedById, session.id)),
        )
      : 0,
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

  const locationLabel =
    [event.locationCity, event.locationCountry].filter(Boolean).join(", ") ||
    event.location;
  const jsonLd =
    event.visibility === "public"
      ? {
          "@context": "https://schema.org",
          "@type": "ImageGallery",
          name: event.name,
          description:
            event.description || `Photos and videos from ${event.name}`,
          url: `${APP_URL}/events/${encodeURIComponent(event.slug)}`,
          ...(event.eventDate
            ? { dateCreated: event.eventDate.toISOString() }
            : {}),
          ...(locationLabel
            ? { contentLocation: { "@type": "Place", name: locationLabel } }
            : {}),
          publisher: {
            "@type": "Organization",
            name: "Hack Club",
            url: "https://hackclub.com",
          },
          associatedMedia: page.items
            .filter((item) => item.mimeType?.startsWith("image/"))
            .slice(0, 20)
            .map((item) => ({
              "@type": "ImageObject",
              name: item.caption || item.filename,
              contentUrl: `${APP_URL}/media/${item.id}?variant=thumbnail&size=md`,
              ...(item.caption ? { caption: item.caption } : {}),
            })),
        }
      : null;

  return (
    <>
      {jsonLd ? (
        <script
          type="application/ld+json"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: serialized structured data
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
          }}
        />
      ) : null}
      <AlbumHeader
        event={{
          id: event.id,
          name: event.name,
          slug: event.slug,
          description: event.description,
          bannerUrl: event.bannerS3Key
            ? getAssetProxyUrl("event-banner", event.id)
            : null,
          eventDate: event.eventDate ? event.eventDate.toISOString() : null,
          location: locationLabel,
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
        isParticipant={Boolean(participant)}
        canEdit={canEdit}
        userPhotoCount={userPhotoCount}
        viewer={
          session ? { id: session.id, isAdmin: session.isGlobalAdmin } : null
        }
        initialItems={page.items}
        initialCursor={page.nextCursor}
        initialPhotoId={photoId}
      />
    </>
  );
}
