"use client";

import { IconPencil, IconSettings } from "@tabler/icons-react";
import { type ReactNode, useState } from "react";
import { useViewer } from "@/components/layout/viewer-provider";
import { Avatar } from "@/components/ui/avatar";
import { Button, ButtonLink } from "@/components/ui/button";
import { Clamped } from "@/components/ui/clamped";
import { EmptyState } from "@/components/ui/page";
import { Spinner } from "@/components/ui/spinner";
import {
  AlbumPile,
  PocketGrid,
} from "@/features/albums/components/album-pocket";
import { FaceSuggestions } from "@/features/faces/components/face-suggestions";
import { Lead } from "@/features/gallery/components/lead";
import { PhotoLibrary } from "@/features/gallery/components/photo-library";
import { SOCIALS, type SocialLinks } from "@/features/users/lib/socials";
import type { Profile } from "@/features/users/queries";
import { useQuery } from "@/hooks/use-query";
import type { MediaItem } from "@/lib/media-types";
import { EditProfileDialog } from "./edit-profile-dialog";

const GALLERIES = ["uploads", "likes", "mentions"] as const;
type Gallery = (typeof GALLERIES)[number];
type Tab = Gallery | "albums" | "suggestions";

const isGallery = (tab: string): tab is Gallery =>
  GALLERIES.includes(tab as Gallery);

export function ProfileView({
  profile,
  uploads,
  initialTab,
}: {
  profile: Profile;
  uploads: { items: MediaItem[]; nextCursor: string | null };
  initialTab?: string;
}) {
  const isMe = useViewer()?.id === profile.id;
  const suggestions = useQuery("faceSuggestions", isMe ? undefined : null);
  const waiting = suggestions.data?.length ?? 0;
  const asksYou = isMe && (waiting > 0 || initialTab === "suggestions");
  const tabs: { value: Tab; label: string }[] = [
    { value: "uploads", label: "Uploads" },
    { value: "likes", label: "Likes" },
    { value: "mentions", label: isMe ? "Of you" : "Of them" },
    { value: "albums", label: "Albums" },
    ...(asksYou
      ? [
          {
            value: "suggestions" as const,
            label: `Is this you? ${waiting || ""}`,
          },
        ]
      : []),
  ];
  const [tab, setTab] = useState<Tab>(
    tabs.find(({ value }) => value === initialTab)?.value ?? "uploads",
  );
  const [editing, setEditing] = useState(false);

  const lead = (
    <Lead
      title={profile.name}
      avatar={<Avatar user={profile} className="size-14 text-3xl sm:size-16" />}
      meta={profile.handle ? <span>@{profile.handle}</span> : undefined}
      description={
        <>
          {profile.bio ? <Clamped>{profile.bio}</Clamped> : null}
          <Socials links={profile.socialLinks} />
        </>
      }
      actions={
        isMe ? (
          <>
            <Button onClick={() => setEditing(true)}>
              <IconPencil size={18} stroke={2.5} />
              Edit profile
            </Button>
            <ButtonLink href="/settings">
              <IconSettings size={18} stroke={2.5} />
              Settings
            </ButtonLink>
          </>
        ) : undefined
      }
    >
      <nav
        aria-label="Profile"
        className="no-scrollbar -mx-2 mt-2 flex overflow-x-auto text-[15px] font-semibold"
      >
        {tabs.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === tab}
            onClick={() => setTab(value)}
            className="h-10 shrink-0 rounded-full px-3 text-ink-3 transition-colors hover:text-ink aria-pressed:text-ink"
          >
            {label}
          </button>
        ))}
      </nav>
    </Lead>
  );

  const content = (): ReactNode => {
    if (tab === "albums") return <Albums profile={profile} isMe={isMe} />;
    return suggestions.data ? (
      <FaceSuggestions
        items={suggestions.data}
        onReviewed={(id) =>
          suggestions.setData(
            (items) => items?.filter((item) => item.id !== id) ?? null,
          )
        }
      />
    ) : (
      <Waiting error={suggestions.error} onRetry={suggestions.refresh} />
    );
  };

  return (
    <>
      {editing ? (
        <EditProfileDialog
          profile={profile}
          onClose={() => setEditing(false)}
        />
      ) : null}
      {isGallery(tab) ? (
        <ProfilePhotos
          key={tab}
          kind={tab}
          profile={profile}
          isMe={isMe}
          lead={lead}
          uploads={uploads}
        />
      ) : (
        <div className="px-1 sm:px-2">
          {lead}
          {content()}
        </div>
      )}
    </>
  );
}

function Waiting({
  error,
  onRetry,
}: {
  error: string | null;
  onRetry: () => void;
}) {
  return error ? (
    <EmptyState
      title="That didn't load"
      action={<Button onClick={onRetry}>Try again</Button>}
    />
  ) : (
    <div className="flex h-64 items-center justify-center">
      <Spinner size="lg" />
    </div>
  );
}

function ProfilePhotos({
  kind,
  profile,
  isMe,
  lead,
  uploads,
}: {
  kind: Gallery;
  profile: Profile;
  isMe: boolean;
  lead: ReactNode;
  uploads: { items: MediaItem[]; nextCursor: string | null };
}) {
  const scope = { kind, userId: profile.id };
  const { data, error, refresh } = useQuery(
    "library",
    kind === "uploads" ? null : { scope },
  );
  const page = kind === "uploads" ? uploads : data;
  if (!page) {
    return (
      <div className="px-1 sm:px-2">
        {lead}
        <Waiting error={error} onRetry={refresh} />
      </div>
    );
  }
  const { name } = profile;
  const empty = {
    uploads: {
      title: "No uploads yet",
      description: isMe
        ? "Join an album and add some!"
        : `${name} hasn't added any.`,
    },
    likes: {
      title: "No likes yet",
      description: isMe ? "Go like something." : `${name} hasn't liked any.`,
    },
    mentions: {
      title: isMe ? "No photos of you yet" : "Nothing here yet",
      description: isMe
        ? "Scan your face and we'll look, or get someone to tag you."
        : `Nobody has tagged ${name}.`,
    },
  }[kind];
  return (
    <PhotoLibrary initial={page} scope={scope} lead={lead} empty={empty} />
  );
}

function Albums({ profile, isMe }: { profile: Profile; isMe: boolean }) {
  const { data, error, refresh } = useQuery("profileAlbums", profile.id);
  if (!data) return <Waiting error={error} onRetry={refresh} />;
  return data.length > 0 ? (
    <PocketGrid>
      {data.map((album, index) => (
        <AlbumPile key={album.id} album={album} at={index} />
      ))}
    </PocketGrid>
  ) : (
    <EmptyState
      title="No albums yet"
      description={
        isMe
          ? "Join one and it'll be here."
          : `${profile.name} hasn't joined any.`
      }
    />
  );
}

function Socials({ links }: { links: SocialLinks | null }) {
  const filled = SOCIALS.filter(({ key }) => links?.[key]);
  if (!links || filled.length === 0) return null;
  return (
    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium [&>*]:inline-flex [&>*]:items-center [&>*]:gap-1.5">
      {filled.map(({ key, label, icon: Icon, url, plain }) => {
        const href = url?.(links[key]);
        const text = (
          <>
            <Icon size={18} aria-label={label} />
            {plain ? label : links[key]}
          </>
        );
        return href ? (
          <a
            key={key}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:underline hover:decoration-2 hover:underline-offset-4"
          >
            {text}
          </a>
        ) : (
          <span key={key}>{text}</span>
        );
      })}
    </div>
  );
}
