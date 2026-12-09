"use client";

import {
  IconChevronRight,
  IconLock,
  IconPencil,
  IconUpload,
} from "@tabler/icons-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import DownloadAllButton from "@/components/events/DownloadAllButton";
import JoinEventButton from "@/components/events/JoinEventButton";
import LeaveEventButton from "@/components/events/LeaveEventButton";
import ParticipantsList from "@/components/events/ParticipantsList";
import BlurMeButton from "@/components/media/BlurMeButton";
import { UploadDialog } from "@/components/shell/UploadDialog";
import { buttonClass } from "@/components/ui/button-class";
import { Button } from "@/components/ui/kit";
import type { PublicUser } from "@/lib/user-display";
import type { MediaItem } from "@/types/media";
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
  const [uploadOpen, setUploadOpen] = useState(false);
  const blur = useBlurFlow({ eventId: event.id, signedIn });

  // The "Blur me" button lives in its own component and announces itself.
  useEffect(() => {
    window.addEventListener("blur-me-toggle", blur.start);
    return () => window.removeEventListener("blur-me-toggle", blur.start);
  }, [blur.start]);

  return (
    <div data-upload-album={isParticipant ? event.id : undefined}>
      <header className="relative isolate px-4 pb-2 pt-4 sm:px-6">
        {event.bannerUrl ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
          >
            <img
              src={event.bannerUrl}
              alt=""
              decoding="async"
              className="h-full w-full object-cover object-center"
            />
            <div className="absolute inset-0 bg-[linear-gradient(90deg,var(--color-canvas)_0%,var(--color-canvas)_30%,transparent_85%)]" />
            <div className="absolute inset-x-0 bottom-0 h-8 bg-linear-to-b from-transparent to-canvas" />
          </div>
        ) : null}
        <nav
          className="flex items-center gap-1.5 text-[13px] text-ink-2"
          aria-label="Breadcrumb"
        >
          <Link href="/events" className="hover:text-ink">
            Albums
          </Link>
          {event.folder ? (
            <>
              <IconChevronRight size={13} />
              <Link
                href={`/series/${event.folder.slug}`}
                className="hover:text-ink"
              >
                {event.folder.name}
              </Link>
            </>
          ) : null}
        </nav>

        <div className="mt-2 flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
          <div className="min-w-0">
            <h1 className="flex items-center gap-2.5 text-3xl font-semibold tracking-tight text-ink">
              {event.name}
              {event.visibility !== "public" ? (
                <span title="Not public" className="text-ink-3">
                  <IconLock size={18} />
                </span>
              ) : null}
            </h1>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-2">
              {event.eventDate ? (
                <span>{dateFormat.format(new Date(event.eventDate))}</span>
              ) : null}
              {event.location ? (
                <Link
                  href={`/map?album=${encodeURIComponent(event.slug)}`}
                  className="hover:text-ink"
                >
                  {event.location}
                </Link>
              ) : null}
              <ParticipantsList
                participants={participants}
                count={participantCount}
              />
            </p>
            {event.description ? (
              <p className="mt-2 max-w-2xl text-sm text-ink-2">
                {event.description}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!signedIn ? (
              <Link href="/auth/signin" className={buttonClass("primary")}>
                Sign in to join
              </Link>
            ) : isParticipant ? (
              <>
                <Button variant="primary" onClick={() => setUploadOpen(true)}>
                  <IconUpload size={16} stroke={2} />
                  Add photos
                </Button>
                <BlurMeButton />
                <LeaveEventButton
                  eventId={event.id}
                  photoCount={userPhotoCount}
                />
              </>
            ) : (
              <JoinEventButton
                eventId={event.id}
                requiresInvite={event.requiresInvite}
              />
            )}
            <DownloadAllButton
              eventId={event.id}
              eventName={event.name}
              mediaCount={photoCount}
              isAdmin={canEdit}
            />
            {canEdit ? (
              <Link
                href={`/admin/events/${event.id}/edit`}
                className={buttonClass("secondary")}
              >
                <IconPencil size={16} stroke={1.75} />
                Edit
              </Link>
            ) : null}
          </div>
        </div>
      </header>

      {blur.bar}
      <PhotoLibrary
        initialItems={initialItems}
        initialCursor={initialCursor}
        scope={{ kind: "event", eventId: event.id }}
        viewer={viewer}
        faceEventId={event.id}
        initialPhotoId={initialPhotoId}
        pickMode={blur.pickMode}
        empty={{
          title: "No photos yet",
          description: isParticipant
            ? "Be the first to add photos to this album."
            : "Join the album to start adding photos.",
          action: isParticipant ? (
            <Button variant="primary" onClick={() => setUploadOpen(true)}>
              Add photos
            </Button>
          ) : undefined,
        }}
      />
      {blur.overlays}

      {uploadOpen ? (
        <UploadDialog eventId={event.id} onClose={() => setUploadOpen(false)} />
      ) : null}
    </div>
  );
}
