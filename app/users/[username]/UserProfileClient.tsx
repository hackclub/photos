"use client";

import {
  IconBrandBluesky,
  IconBrandDiscord,
  IconBrandGithub,
  IconBrandInstagram,
  IconBrandLinkedin,
  IconBrandMastodon,
  IconBrandReddit,
  IconBrandTelegram,
  IconBrandTiktok,
  IconBrandTwitch,
  IconBrandX,
  IconDownload,
  IconEyeOff,
  IconFlag,
  IconLock,
  IconPencil,
  IconShieldCheck,
  IconTrash,
  IconWorld,
} from "@tabler/icons-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { getMyFaceSuggestions } from "@/app/actions/face-suggestions";
import { getLibraryPage, type LibraryScope } from "@/app/actions/library";
import { deleteAccount } from "@/app/actions/users";
import { Photo } from "@/components/photos/Photo";
import { PhotoLibrary } from "@/components/photos/PhotoLibrary";
import { Button, EmptyState, IconButton, Segmented } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import UserAvatar from "@/components/ui/UserAvatar";
import DeleteAccountModal from "@/components/users/DeleteAccountModal";
import EditProfileModal from "@/components/users/EditProfileModal";
import PrivacyPanel from "@/components/users/PrivacyPanel";
import UserBlurRequests from "@/components/users/UserBlurRequests";
import UserReports from "@/components/users/UserReports";
import { useAuth } from "@/hooks/useAuth";
import { logger } from "@/lib/client-logger";
import { SOCIAL_URLS } from "@/lib/constants";
import type { MediaItem } from "@/types/media";
import { getUserAlbums, type ProfileAlbum } from "./actions";
import { FaceSuggestions, type PendingFaceSuggestion } from "./FaceSuggestions";

interface User {
  id: string;
  name: string;
  preferredName?: string | null;
  handle?: string | null;
  createdAt: Date;
  isBanned?: boolean;
  bannedAt?: Date | null;
  banReason?: string | null;
  bio?: string | null;
  socialLinks?: Record<string, string> | null;
  slackId?: string | null;
  storageLimit?: number;
  isGlobalAdmin?: boolean;
}

type Tab = "uploads" | "likes" | "mentions" | "albums" | "suggestions";
type Panel = "privacy" | "blur" | "reports" | null;
type Viewer = { id: string; isAdmin: boolean } | null;

const monthYear = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function normalizeTab(tab: string): Tab {
  if (
    tab === "likes" ||
    tab === "mentions" ||
    tab === "albums" ||
    tab === "suggestions"
  )
    return tab;
  return "uploads";
}

export default function UserProfileClient({
  user: initialUser,
  currentUserId,
  isOwnProfile,
  initialTab,
  isAdmin,
}: {
  user: User;
  currentUserId?: string;
  isOwnProfile: boolean;
  initialTab: string;
  isAdmin?: boolean;
}) {
  const router = useRouter();
  const { refreshUser } = useAuth();
  const [user, setUser] = useState(initialUser);
  const [tab, setTab] = useState<Tab>(
    initialTab === "suggestions" && !isOwnProfile
      ? "uploads"
      : normalizeTab(initialTab),
  );
  const [suggestions, setSuggestions] = useState<
    PendingFaceSuggestion[] | null
  >(null);
  const [suggestionsError, setSuggestionsError] = useState(false);
  useEffect(() => {
    if (!isOwnProfile) return;
    getMyFaceSuggestions()
      .then(setSuggestions)
      .catch(() => setSuggestionsError(true));
  }, [isOwnProfile]);
  const [isEditing, setIsEditing] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [deletePreview, setDeletePreview] = useState<MediaItem[]>([]);

  const viewer: Viewer = currentUserId
    ? { id: currentUserId, isAdmin: Boolean(isAdmin) }
    : null;

  useEffect(() => {
    setUser(initialUser);
  }, [initialUser]);

  useEffect(() => {
    if (!showDeleteModal || deletePreview.length > 0) return;
    getLibraryPage({ scope: { kind: "uploads", userId: user.id }, limit: 50 })
      .then((page) => setDeletePreview(page.items))
      .catch((error) => logger.error("Error loading uploads preview:", error));
  }, [showDeleteModal, deletePreview.length, user.id]);

  const handleDeleteAccount = async () => {
    try {
      const result = await deleteAccount();
      if (result.success) {
        await fetch("/api/auth/signout", { method: "POST" });
        setTimeout(() => {
          window.location.href = "/account-deleted";
        }, 100);
      } else {
        logger.error("Failed to delete account:", result.error);
        alert("Failed to delete account. Please try again.");
      }
    } catch (error) {
      logger.error("Error deleting account:", error);
      alert("An error occurred while deleting your account.");
    }
  };

  const togglePanel = (next: Exclude<Panel, null>) =>
    setPanel((current) => (current === next ? null : next));

  const displayName = user.preferredName || user.name;

  return (
    <>
      {isEditing ? (
        <EditProfileModal
          user={user}
          onClose={() => setIsEditing(false)}
          onSave={async () => {
            await refreshUser();
            router.refresh();
          }}
        />
      ) : null}

      <DeleteAccountModal
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={handleDeleteAccount}
        user={user}
        uploads={deletePreview}
      />

      <header className="px-4 pb-4 pt-6 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
          <div className="flex min-w-0 items-center gap-4">
            <div className="size-16 shrink-0 overflow-hidden rounded-full bg-surface sm:size-20">
              <UserAvatar
                user={user}
                size="xl"
                className="size-full! text-2xl!"
              />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-2xl font-semibold tracking-tight text-ink">
                {displayName}
              </h1>
              {user.handle ? (
                <p className="mt-0.5 text-sm text-ink-3">@{user.handle}</p>
              ) : null}
            </div>
          </div>

          {isOwnProfile ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <Button onClick={() => setIsEditing(true)}>
                <IconPencil size={16} stroke={1.75} />
                Edit profile
              </Button>
              <IconButton
                label="Download my data"
                onClick={() => router.push("/settings/data-export")}
              >
                <IconDownload size={18} stroke={1.75} />
              </IconButton>
              <IconButton
                label="Privacy and data"
                active={panel === "privacy"}
                onClick={() => togglePanel("privacy")}
              >
                <IconShieldCheck size={18} stroke={1.75} />
              </IconButton>
              <IconButton
                label="My reports"
                active={panel === "reports"}
                onClick={() => togglePanel("reports")}
              >
                <IconFlag size={18} stroke={1.75} />
              </IconButton>
              <IconButton
                label="My blur requests"
                active={panel === "blur"}
                onClick={() => togglePanel("blur")}
              >
                <IconEyeOff size={18} stroke={1.75} />
              </IconButton>
              <IconButton
                label="Delete account"
                className="hover:text-red-400"
                onClick={() => setShowDeleteModal(true)}
              >
                <IconTrash size={18} stroke={1.75} />
              </IconButton>
            </div>
          ) : null}
        </div>

        {user.bio ? (
          <p className="mt-4 max-w-2xl whitespace-pre-wrap text-sm text-ink-2">
            {user.bio}
          </p>
        ) : null}
        <SocialLinks links={user.socialLinks} />
      </header>

      {panel && isOwnProfile ? (
        <section className="px-4 pb-10 sm:px-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-medium text-ink">
              {panel === "privacy"
                ? "Privacy and data"
                : panel === "blur"
                  ? "My blur requests"
                  : "My reports"}
            </h2>
            <Button variant="ghost" onClick={() => setPanel(null)}>
              Close
            </Button>
          </div>
          {panel === "privacy" ? (
            <PrivacyPanel />
          ) : panel === "blur" ? (
            <UserBlurRequests />
          ) : (
            <UserReports />
          )}
        </section>
      ) : (
        <>
          <div className="overflow-x-auto px-4 pb-3 sm:px-6">
            <Segmented
              value={tab}
              onChange={setTab}
              options={[
                { value: "uploads", label: "Uploads" },
                { value: "likes", label: "Likes" },
                {
                  value: "mentions",
                  label: isOwnProfile ? "Of you" : "Of them",
                },
                { value: "albums", label: "Albums" },
                ...(isOwnProfile
                  ? [
                      {
                        value: "suggestions" as const,
                        label: `Suggestions${suggestions ? ` (${suggestions.length})` : ""}`,
                      },
                    ]
                  : []),
              ]}
            />
          </div>
          {tab === "suggestions" && isOwnProfile ? (
            suggestionsError ? (
              <EmptyState
                title="Couldn't load suggestions"
                action={
                  <Button
                    onClick={() => {
                      setSuggestionsError(false);
                      getMyFaceSuggestions()
                        .then(setSuggestions)
                        .catch(() => setSuggestionsError(true));
                    }}
                  >
                    Try again
                  </Button>
                }
              />
            ) : suggestions ? (
              <FaceSuggestions
                items={suggestions}
                onReviewed={(id) =>
                  setSuggestions(
                    (items) => items?.filter((item) => item.id !== id) ?? [],
                  )
                }
              />
            ) : (
              <div className="flex justify-center px-6 py-10">
                <LoadingSpinner label="Loading suggestions…" />
              </div>
            )
          ) : tab === "albums" ? (
            <ProfileAlbums
              userId={user.id}
              isOwnProfile={isOwnProfile}
              name={displayName}
            />
          ) : (
            <ProfileGallery
              key={tab}
              kind={tab === "suggestions" ? "uploads" : tab}
              userId={user.id}
              viewer={viewer}
              isOwnProfile={isOwnProfile}
              name={displayName}
            />
          )}
        </>
      )}
    </>
  );
}

function ProfileGallery({
  kind,
  userId,
  viewer,
  isOwnProfile,
  name,
}: {
  kind: "uploads" | "likes" | "mentions";
  userId: string;
  viewer: Viewer;
  isOwnProfile: boolean;
  name: string;
}) {
  const [page, setPage] = useState<{
    items: MediaItem[];
    nextCursor: string | null;
  } | null>(null);
  const [failed, setFailed] = useState(false);
  const scope: LibraryScope = { kind, userId };

  const load = useCallback(() => {
    setFailed(false);
    getLibraryPage({ scope: { kind, userId } })
      .then(setPage)
      .catch((error) => {
        logger.error("Error loading profile photos:", error);
        setFailed(true);
      });
  }, [kind, userId]);

  useEffect(() => {
    load();
  }, [load]);

  if (failed) {
    return (
      <EmptyState
        title="Couldn't load photos"
        action={<Button onClick={load}>Try again</Button>}
      />
    );
  }
  if (!page) {
    return (
      <div className="mx-6 flex h-64 items-center justify-center rounded-panel bg-surface">
        <LoadingSpinner label="Loading photos…" />
      </div>
    );
  }

  const empties = {
    uploads: {
      title: "No uploads yet",
      description: isOwnProfile
        ? "Join an album and add your first photos."
        : `${name} hasn't uploaded any photos yet.`,
    },
    likes: {
      title: "No likes yet",
      description: isOwnProfile
        ? "Photos you like will appear here."
        : `${name} hasn't liked any photos yet.`,
    },
    mentions: {
      title: "Nothing here yet",
      description: isOwnProfile
        ? "Photos you appear in will show up here."
        : `${name} hasn't been tagged in any photos yet.`,
    },
  } as const;

  return (
    <PhotoLibrary
      initialItems={page.items}
      initialCursor={page.nextCursor}
      scope={scope}
      viewer={viewer}
      empty={empties[kind]}
    />
  );
}

function ProfileAlbums({
  userId,
  isOwnProfile,
  name,
}: {
  userId: string;
  isOwnProfile: boolean;
  name: string;
}) {
  const [albums, setAlbums] = useState<ProfileAlbum[] | null>(null);

  useEffect(() => {
    getUserAlbums(userId)
      .then(setAlbums)
      .catch((error) => {
        logger.error("Error loading albums:", error);
        setAlbums([]);
      });
  }, [userId]);

  if (!albums) {
    return (
      <div className="mx-6 flex h-40 items-center justify-center rounded-panel bg-surface">
        <LoadingSpinner label="Loading albums…" />
      </div>
    );
  }
  if (albums.length === 0) {
    return (
      <EmptyState
        title="No albums yet"
        description={
          isOwnProfile
            ? "Join an album to see it here."
            : `${name} hasn't joined any albums yet.`
        }
      />
    );
  }
  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-6 px-4 pb-10 sm:grid-cols-3 sm:gap-x-4 sm:px-6 lg:grid-cols-4 2xl:grid-cols-6">
      {albums.map((album) => (
        <li key={album.id}>
          <Link href={`/events/${album.slug}`} className="group block">
            <div className="aspect-[4/3] overflow-hidden rounded-panel bg-surface">
              {album.cover ? (
                <Photo
                  src={album.cover}
                  blurDataURL={album.coverBlurDataURL}
                  alt={album.name}
                  className="size-full"
                />
              ) : null}
            </div>
            <div className="mt-2.5 px-0.5">
              <p className="flex items-center gap-1.5 truncate text-sm font-medium text-ink">
                <span className="truncate">{album.name}</span>
                {album.visibility !== "public" ? (
                  <IconLock size={13} className="shrink-0 text-ink-3" />
                ) : null}
              </p>
              <p className="mt-0.5 truncate text-xs text-ink-3">
                {[
                  album.eventDate
                    ? monthYear.format(new Date(album.eventDate))
                    : null,
                  album.location,
                ]
                  .filter(Boolean)
                  .join(" · ") || " "}
              </p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function SocialLinks({ links }: { links?: Record<string, string> | null }) {
  if (!links) return null;
  const strip = (value: string) => value.replace(/^@/, "");
  const items: {
    key: string;
    icon: ReactNode;
    label: string;
    href?: string;
  }[] = [];
  const add = (key: string, icon: ReactNode, label: string, href?: string) => {
    if (links[key]) items.push({ key, icon, label, href });
  };
  const size = 15;
  add("website", <IconWorld size={size} />, "Website", links.website);
  add(
    "github",
    <IconBrandGithub size={size} />,
    links.github ?? "",
    `${SOCIAL_URLS.GITHUB}${strip(links.github ?? "")}`,
  );
  add(
    "twitter",
    <IconBrandX size={size} />,
    links.twitter ?? "",
    `${SOCIAL_URLS.X}${strip(links.twitter ?? "")}`,
  );
  add(
    "instagram",
    <IconBrandInstagram size={size} />,
    links.instagram ?? "",
    `${SOCIAL_URLS.INSTAGRAM}${strip(links.instagram ?? "")}`,
  );
  add(
    "bluesky",
    <IconBrandBluesky size={size} />,
    links.bluesky ?? "",
    `${SOCIAL_URLS.BLUESKY}${links.bluesky ?? ""}`,
  );
  const mastodon = links.mastodon ?? "";
  add(
    "mastodon",
    <IconBrandMastodon size={size} />,
    "Mastodon",
    mastodon.includes("@")
      ? `https://${mastodon.split("@")[2]}/@${mastodon.split("@")[1]}`
      : undefined,
  );
  add(
    "linkedin",
    <IconBrandLinkedin size={size} />,
    "LinkedIn",
    `${SOCIAL_URLS.LINKEDIN}${links.linkedin ?? ""}`,
  );
  add("discord", <IconBrandDiscord size={size} />, links.discord ?? "");
  add(
    "reddit",
    <IconBrandReddit size={size} />,
    links.reddit ?? "",
    `${SOCIAL_URLS.REDDIT}${links.reddit ?? ""}`,
  );
  add(
    "telegram",
    <IconBrandTelegram size={size} />,
    links.telegram ?? "",
    `${SOCIAL_URLS.TELEGRAM}${links.telegram ?? ""}`,
  );
  add(
    "twitch",
    <IconBrandTwitch size={size} />,
    links.twitch ?? "",
    `${SOCIAL_URLS.TWITCH}${links.twitch ?? ""}`,
  );
  add(
    "tiktok",
    <IconBrandTiktok size={size} />,
    links.tiktok ?? "",
    `${SOCIAL_URLS.TIKTOK}${strip(links.tiktok ?? "")}`,
  );
  if (items.length === 0) return null;

  const cls = "inline-flex items-center gap-1.5 text-[13px] text-ink-2";
  return (
    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
      {items.map((item) =>
        item.href ? (
          <a
            key={item.key}
            href={
              item.href.startsWith("http") ? item.href : `https://${item.href}`
            }
            target="_blank"
            rel="noopener noreferrer"
            className={`${cls} hover:text-ink`}
          >
            {item.icon}
            {item.label}
          </a>
        ) : (
          <span key={item.key} className={cls}>
            {item.icon}
            {item.label}
          </span>
        ),
      )}
    </div>
  );
}
