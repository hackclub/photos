"use client";

import {
  IconDownload,
  IconEyeOff,
  IconPencil,
  IconPlus,
} from "@tabler/icons-react";
import Link from "next/link";
import { useViewer } from "@/components/layout/viewer-provider";
import { Button, ButtonLink, COMPACT } from "@/components/ui/button";
import { downloadAlbum, usePacking } from "@/features/albums/download";
import type { AlbumPage } from "@/features/albums/queries";
import { useBlurFlow } from "@/features/blur/components/use-blur-flow";
import { Lead } from "@/features/gallery/components/lead";
import { PhotoLibrary } from "@/features/gallery/components/photo-library";
import { pickAndUpload } from "@/features/uploads/lib/pick";
import type { MediaItem } from "@/lib/media-types";
import { JoinButton } from "./join-button";
import { LeaveButton } from "./leave-button";
import { Members } from "./members";

const fullDate = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

export function AlbumView({
  album,
  photos,
  openPhoto,
}: {
  album: AlbumPage;
  photos: { items: MediaItem[]; nextCursor: string | null };
  openPhoto?: string;
}) {
  const viewer = useViewer();
  const blur = useBlurFlow(album.id);
  const { folder, isMember } = album;
  const here = `/events/${album.slug}`;

  return (
    <div
      {...(isMember && {
        "data-upload-album": album.id,
        "data-upload-album-name": album.name,
        "data-upload-album-slug": album.slug,
      })}
    >
      <PhotoLibrary
        initial={photos}
        scope={{ kind: "event", eventId: album.id }}
        faces={{ eventId: album.id }}
        openPhoto={openPhoto}
        pickMode={blur.pickMode}
        empty={{
          title: "No photos yet",
          description: isMember
            ? "Got any? Add them."
            : "Join the album to add some.",
          action: isMember ? (
            <Button variant="primary" size="lg" onClick={pickAndUpload}>
              Add photos
            </Button>
          ) : undefined,
        }}
        lead={
          <Lead
            title={album.name}
            self={here}
            banner={album.bannerUrl}
            locked={album.visibility !== "public"}
            back={
              folder
                ? { href: `/series/${folder.slug}`, label: folder.name }
                : { href: "/events", label: "Albums" }
            }
            description={album.description}
            meta={
              <>
                {album.eventDate ? (
                  <span>{fullDate.format(new Date(album.eventDate))}</span>
                ) : null}
                {album.location ? (
                  <Link
                    href={`/map?album=${album.slug}`}
                    className="hover:underline hover:decoration-2 hover:underline-offset-4"
                  >
                    {album.location}
                  </Link>
                ) : null}
                {album.memberCount > 0 ? (
                  <Members members={album.members} count={album.memberCount} />
                ) : null}
              </>
            }
            actions={
              <>
                {!viewer ? (
                  <ButtonLink
                    variant="primary"
                    href={`/auth/signin?${new URLSearchParams({ callbackUrl: here })}`}
                  >
                    Sign in to join
                  </ButtonLink>
                ) : isMember ? (
                  <>
                    <Button onClick={pickAndUpload}>
                      <IconPlus
                        size={18}
                        stroke={2.5}
                        className="max-sm:hidden"
                      />
                      Add photos
                    </Button>
                    <Button onClick={blur.start}>
                      <IconEyeOff size={18} stroke={2.5} />
                      Blur me
                    </Button>
                  </>
                ) : (
                  <JoinButton
                    eventId={album.id}
                    requiresInvite={album.requiresInvite}
                  />
                )}
                {album.photoCount > 0 ? (
                  <DownloadButton eventId={album.id} here={here} />
                ) : null}
                {album.canEdit ? (
                  <ButtonLink
                    href={`/admin/events/${album.id}/edit`}
                    title="Edit"
                    className={COMPACT}
                  >
                    <IconPencil size={18} stroke={2.5} />
                    <span className="max-sm:sr-only">Edit</span>
                  </ButtonLink>
                ) : null}
                {isMember && viewer ? (
                  <LeaveButton
                    event={album}
                    userId={viewer.id}
                    photoCount={album.myPhotoCount}
                  />
                ) : null}
              </>
            }
          />
        }
      />
      {blur.overlays}
    </div>
  );
}

/** The whole album in one zip. */
function DownloadButton({ eventId, here }: { eventId: string; here: string }) {
  const viewer = useViewer();
  const progress = usePacking(eventId);
  const label = (
    <>
      <IconDownload size={18} stroke={2.5} />
      <span className="max-sm:sr-only">Download all</span>
    </>
  );
  return viewer ? (
    <Button
      title="Download all"
      className={progress === null ? COMPACT : undefined}
      pending={progress !== null && `Packing ${progress}%`}
      onClick={() => void downloadAlbum(eventId)}
    >
      {label}
    </Button>
  ) : (
    <ButtonLink
      title="Sign in to download"
      className={COMPACT}
      href={`/auth/signin?${new URLSearchParams({ callbackUrl: here })}`}
    >
      {label}
    </ButtonLink>
  );
}
