"use client";

import { IconPencil, IconPlus } from "@tabler/icons-react";
import Link from "next/link";
import { useEffect } from "react";
import DownloadAllButton from "@/components/events/DownloadAllButton";
import JoinEventButton from "@/components/events/JoinEventButton";
import LeaveEventButton from "@/components/events/LeaveEventButton";
import ParticipantsList from "@/components/events/ParticipantsList";
import BlurMeButton from "@/components/media/BlurMeButton";
import { buttonClass, COMPACT } from "@/components/ui/button-class";
import { Button } from "@/components/ui/kit";
import { pickAndUpload } from "@/lib/media/pick-files";
import type { PublicUser } from "@/lib/user-display";
import type { MediaItem } from "@/types/media";
import { Lead } from "./Lead";
import { PhotoLibrary } from "./PhotoLibrary";
import { useBlurFlow } from "./useBlurFlow";

type Props = {
  event: {
    id: string;
    name: string;
    slug: string;
    description: string | null;
    bannerUrl: string | null;
    eventDate: string | null;
    location: string | null;
    visibility: "public" | "auth_required" | "unlisted";
    requiresInvite: boolean;
    folder: { name: string; slug: string } | null;
  };
  participants: { user: PublicUser; joinedAt: string }[];
  participantCount: number;
  photoCount: number;
  signedIn: boolean;
  isParticipant: boolean;
  canEdit: boolean;
  userPhotoCount: number;
  viewer: { id: string; isAdmin: boolean } | null;
  initialItems: MediaItem[];
  initialCursor: string | null;
  initialPhotoId?: string;
};

const dateFormat = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

export default function AlbumHeader({
  event,
  participants,
  participantCount,
  photoCount,
  signedIn,
  isParticipant,
  canEdit,
  userPhotoCount,
  viewer,
  initialItems,
  initialCursor,
  initialPhotoId,
}: Props) {
  const blur = useBlurFlow({ eventId: event.id, signedIn });

  // The "Blur me" button lives in its own component and announces itself.
  useEffect(() => {
    window.addEventListener("blur-me-toggle", blur.start);
    return () => window.removeEventListener("blur-me-toggle", blur.start);
  }, [blur.start]);

  const lead = (
    <Lead
      title={event.name}
      self={`/events/${event.slug}`}
      banner={event.bannerUrl}
      locked={event.visibility !== "public"}
      back={
        event.folder
          ? { href: `/series/${event.folder.slug}`, label: event.folder.name }
          : { href: "/events", label: "Albums" }
      }
      description={event.description}
      meta={
        <>
          {event.eventDate ? (
            <span>{dateFormat.format(new Date(event.eventDate))}</span>
          ) : null}
          {event.location ? (
            <Link
              href={`/map?album=${encodeURIComponent(event.slug)}`}
              className="hover:underline hover:decoration-2 hover:underline-offset-4"
            >
              {event.location}
            </Link>
          ) : null}
          {participantCount > 0 ? (
            <ParticipantsList
              participants={participants}
              count={participantCount}
            />
          ) : null}
        </>
      }
      actions={
        <>
          {!signedIn ? (
            <Link
              href={`/auth/signin?callbackUrl=${encodeURIComponent(`/events/${event.slug}`)}`}
              className={buttonClass("primary")}
            >
              Sign in to join
            </Link>
          ) : isParticipant ? (
            <Button onClick={() => void pickAndUpload()}>
              <IconPlus size={18} stroke={2.5} className="max-sm:hidden" />
              Add photos
            </Button>
          ) : (
            <JoinEventButton
              eventId={event.id}
              requiresInvite={event.requiresInvite}
            />
          )}
          {isParticipant ? <BlurMeButton /> : null}
          {photoCount > 0 ? (
            <DownloadAllButton
              eventId={event.id}
              eventName={event.name}
              mediaCount={photoCount}
              isAdmin={canEdit}
            />
          ) : null}
          {canEdit ? (
            <Link
              href={`/admin/events/${event.id}/edit`}
              title="Edit"
              className={buttonClass("secondary", "md", COMPACT)}
            >
              <IconPencil size={18} stroke={2.5} />
              <span className="max-sm:sr-only">Edit</span>
            </Link>
          ) : null}
          {isParticipant && viewer ? (
            <LeaveEventButton
              eventId={event.id}
              eventName={event.name}
              userId={viewer.id}
              photoCount={userPhotoCount}
            />
          ) : null}
        </>
      }
    />
  );

  return (
    <div
      data-upload-album={isParticipant ? event.id : undefined}
      data-upload-album-name={isParticipant ? event.name : undefined}
    >
      <PhotoLibrary
        initialItems={initialItems}
        initialCursor={initialCursor}
        scope={{ kind: "event", eventId: event.id }}
        viewer={viewer}
        faceEventId={event.id}
        initialPhotoId={initialPhotoId}
        pickMode={blur.pickMode}
        lead={lead}
        empty={{
          title: "No photos yet",
          description: isParticipant
            ? "Got any? Add them."
            : "Join the album to add some.",
          action: isParticipant ? (
            <Button
              variant="primary"
              size="lg"
              onClick={() => void pickAndUpload()}
            >
              Add photos
            </Button>
          ) : undefined,
        }}
      />
      {blur.overlays}
    </div>
  );
}
