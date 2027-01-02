"use client";

import {
  IconDots,
  IconDownload,
  IconEyeOff,
  IconFlag,
  IconPencil,
  IconShieldCheck,
  IconTrash,
} from "@tabler/icons-react";
import { type ReactNode, useState } from "react";
import { useViewer } from "@/components/layout/viewer-provider";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { MenuItem, MenuLink, Popover } from "@/components/ui/menu";
import { EmptyState } from "@/components/ui/page";
import { Spinner } from "@/components/ui/spinner";
import {
  AlbumPile,
  PocketGrid,
} from "@/features/albums/components/album-pocket";
import { FaceSuggestions } from "@/features/faces/components/face-suggestions";
import { PrivacyPanel } from "@/features/faces/components/privacy-panel";
import { Lead } from "@/features/gallery/components/lead";
import { PhotoLibrary } from "@/features/gallery/components/photo-library";
import { deleteAccount } from "@/features/users/actions";
import { SOCIALS, type SocialLinks } from "@/features/users/lib/socials";
import type { Profile } from "@/features/users/queries";
import { useQuery } from "@/hooks/use-query";
import type { MediaItem } from "@/lib/media-types";
import { EditProfileDialog } from "./edit-profile-dialog";
import { HoldToDelete } from "./hold-to-delete";
import { MyBlurs, MyReports } from "./my-requests";

const GALLERIES = ["uploads", "likes", "mentions"] as const;
type Gallery = (typeof GALLERIES)[number];
type Tab = Gallery | "albums" | "suggestions";
type Panel = "privacy" | "blurs" | "reports";

const isGallery = (tab: string): tab is Gallery =>
  GALLERIES.includes(tab as Gallery);

const PANELS: Record<Panel, string> = {
  privacy: "Who sees what",
  blurs: "My blurs",
  reports: "My reports",
};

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
  const tabs: { value: Tab; label: string }[] = [
    { value: "uploads", label: "Uploads" },
    { value: "likes", label: "Likes" },
    { value: "mentions", label: isMe ? "Of you" : "Of them" },
    { value: "albums", label: "Albums" },
    ...(isMe ? [{ value: "suggestions" as const, label: "Is this you?" }] : []),
  ];
  const [tab, setTab] = useState<Tab>(
    tabs.find(({ value }) => value === initialTab)?.value ?? "uploads",
  );
  const [panel, setPanel] = useState<Panel | null>(null);
  const [doing, setDoing] = useState<"edit" | "delete" | null>(null);
  const suggestions = useQuery("faceSuggestions", isMe ? undefined : null);
  const waiting = suggestions.data?.length;

  const lead = (
    <Lead
      title={profile.name}
      avatar={<Avatar user={profile} className="size-14 text-3xl sm:size-16" />}
      meta={profile.handle ? <span>@{profile.handle}</span> : undefined}
      description={
        <>
          {profile.bio ? (
            <p className="whitespace-pre-wrap">{profile.bio}</p>
          ) : null}
          <Socials links={profile.socialLinks} />
        </>
      }
      actions={
        isMe ? (
          <>
            <Button onClick={() => setDoing("edit")}>
              <IconPencil size={18} stroke={2.5} />
              Edit profile
            </Button>
            <Popover
              label="More"
              trigger={
                <>
                  <IconDots size={18} stroke={3} />
                  More
                </>
              }
              buttonClassName="h-10 w-auto gap-2 bg-raised px-4 text-sm font-semibold text-ink hover:bg-hover"
              className="w-60"
            >
              <MenuItem onClick={() => setPanel("privacy")}>
                <IconShieldCheck stroke={2.25} />
                Privacy
              </MenuItem>
              <MenuItem onClick={() => setPanel("blurs")}>
                <IconEyeOff stroke={2.25} />
                My blurs
              </MenuItem>
              <MenuItem onClick={() => setPanel("reports")}>
                <IconFlag stroke={2.25} />
                My reports
              </MenuItem>
              <MenuLink href="/settings#data">
                <IconDownload stroke={2.25} />
                Export my data
              </MenuLink>
              <MenuItem onClick={() => setDoing("delete")}>
                <IconTrash stroke={2.25} />
                Delete my account
              </MenuItem>
            </Popover>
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
            aria-pressed={!panel && value === tab}
            onClick={() => {
              setPanel(null);
              setTab(value);
            }}
            className="h-10 shrink-0 rounded-full px-3 text-ink-3 transition-colors hover:text-ink aria-pressed:text-ink"
          >
            {label}
            {value === "suggestions" && waiting ? ` ${waiting}` : null}
          </button>
        ))}
      </nav>
    </Lead>
  );

  const content = (): ReactNode => {
    if (panel) {
      return (
        <section className="px-3 pb-10 sm:px-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="lettering text-3xl text-ink">{PANELS[panel]}</h2>
            <Button onClick={() => setPanel(null)}>Close</Button>
          </div>
          {panel === "privacy" ? (
            <Privacy />
          ) : panel === "blurs" ? (
            <MyBlurs />
          ) : (
            <MyReports />
          )}
        </section>
      );
    }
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
      {doing === "edit" ? (
        <EditProfileDialog profile={profile} onClose={() => setDoing(null)} />
      ) : null}
      {doing === "delete" ? (
        <HoldToDelete
          title="Delete your account?"
          busyTitle="Deleting everything"
          action="Hold to delete it all"
          seconds={8}
          photos={uploads.items}
          onClose={() => setDoing(null)}
          onConfirm={async () => {
            const result = await deleteAccount();
            if (!result.success) return result;
            window.location.assign("/account-deleted");
            // Stay as you are until the next page is here.
            return new Promise<never>(() => {});
          }}
        >
          Your photos, comments, likes and profile all go. Nobody can get them
          back, not even us.
        </HoldToDelete>
      ) : null}
      {!panel && isGallery(tab) ? (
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

function Privacy() {
  const { data, error, refresh } = useQuery("privacy", undefined);
  return data ? (
    <PrivacyPanel overview={data} />
  ) : (
    <Waiting error={error} onRetry={refresh} />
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
