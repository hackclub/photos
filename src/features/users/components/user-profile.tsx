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
  IconDots,
  IconDownload,
  IconEyeOff,
  IconFlag,
  IconPencil,
  IconShieldCheck,
  IconTrash,
  IconWorld,
} from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useAuth } from "@/components/layout/auth-provider";
import { Button, EmptyState } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/loading-spinner";
import UserAvatar from "@/components/ui/user-avatar";
import {
  AlbumPocket,
  PocketGrid,
} from "@/features/albums/components/album-pocket";
import { albumMeta } from "@/features/albums/components/albums-view";
import UserBlurRequests from "@/features/blur/components/user-blur-requests";
import {
  FaceSuggestions,
  type PendingFaceSuggestion,
} from "@/features/faces/components/face-suggestions";
import PrivacyPanel from "@/features/faces/components/privacy-panel";
import { getMyFaceSuggestions } from "@/features/faces/suggestion-actions";
import {
  getLibraryPage,
  type LibraryPage,
  type LibraryScope,
} from "@/features/gallery/actions";
import { Lead } from "@/features/gallery/components/lead";
import { PhotoLibrary } from "@/features/gallery/components/photo-library";
import { deleteAccount } from "@/features/users/actions";
import {
  getUserAlbums,
  type ProfileAlbum,
} from "@/features/users/profile-actions";
import { logger } from "@/lib/client-logger";
import { SOCIAL_URLS } from "@/lib/constants";
import type { MediaItem } from "@/lib/media-types";
import { plainError } from "@/lib/plain-error";
import DeleteAccountModal from "./delete-account-modal";
import EditProfileModal from "./edit-profile-modal";
import UserReports from "./user-reports";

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
  initialUploads,
}: {
  user: User;
  currentUserId?: string;
  isOwnProfile: boolean;
  initialTab: string;
  isAdmin?: boolean;
  initialUploads: LibraryPage;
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
      if (!result.success) return plainError(result.error);
      await fetch("/api/auth/signout", { method: "POST" });
      window.location.href = "/account-deleted";
      // Stay as you are until the next page is here.
      return new Promise<never>(() => {});
    } catch (error) {
      logger.error("Error deleting account:", error);
      return plainError(null);
    }
  };

  const togglePanel = (next: Exclude<Panel, null>) =>
    setPanel((current) => (current === next ? null : next));

  const displayName = user.preferredName || user.name;
  const tabs: { value: Tab; label: string }[] = [
    { value: "uploads", label: "Uploads" },
    { value: "likes", label: "Likes" },
    { value: "mentions", label: isOwnProfile ? "Of you" : "Of them" },
    { value: "albums", label: "Albums" },
    ...(isOwnProfile
      ? [
          {
            value: "suggestions" as const,
            label: `Is this you?${suggestions?.length ? ` ${suggestions.length}` : ""}`,
          },
        ]
      : []),
  ];
  const lead = (
    <Lead
      title={displayName}
      avatar={
        <div className="size-14 shrink-0 overflow-hidden rounded-full bg-raised text-ink sm:size-16">
          <UserAvatar user={user} size="xl" className="size-full! text-3xl!" />
        </div>
      }
      meta={user.handle ? <span>@{user.handle}</span> : undefined}
      description={
        <>
          {user.bio ? <p className="whitespace-pre-wrap">{user.bio}</p> : null}
          <SocialLinks links={user.socialLinks} />
        </>
      }
      actions={
        isOwnProfile ? (
          <>
            <Button onClick={() => setIsEditing(true)}>
              <IconPencil size={18} stroke={2.5} />
              Edit profile
            </Button>
            <ProfileMenu
              onPanel={togglePanel}
              onExport={() => router.push("/settings#data")}
              onDelete={() => setShowDeleteModal(true)}
            />
          </>
        ) : undefined
      }
    >
      <nav
        aria-label="Profile"
        className="no-scrollbar -mx-2 mt-2 flex overflow-x-auto text-[15px] font-semibold"
      >
        {tabs.map((entry) => {
          const on = !panel && entry.value === tab;
          return (
            <button
              key={entry.value}
              type="button"
              aria-pressed={on}
              onClick={() => {
                setPanel(null);
                setTab(entry.value);
              }}
              className={`h-10 shrink-0 rounded-full px-3 transition-colors ${on ? "text-ink" : "text-ink-3 hover:text-ink"}`}
            >
              {entry.label}
            </button>
          );
        })}
      </nav>
    </Lead>
  );
  const besideLead = (children: ReactNode) => (
    <div className="px-1 sm:px-2">
      {lead}
      {children}
    </div>
  );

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
        uploads={deletePreview}
      />

      {panel && isOwnProfile ? (
        besideLead(
          <section className="px-3 pb-10 sm:px-6">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="lettering text-3xl text-ink">
                {panel === "privacy"
                  ? "Who sees what"
                  : panel === "blur"
                    ? "My blurs"
                    : "My reports"}
              </h2>
              <Button onClick={() => setPanel(null)}>Close</Button>
            </div>
            {panel === "privacy" ? (
              <PrivacyPanel />
            ) : panel === "blur" ? (
              <UserBlurRequests />
            ) : (
              <UserReports />
            )}
          </section>,
        )
      ) : tab === "suggestions" && isOwnProfile ? (
        besideLead(
          suggestionsError ? (
            <EmptyState
              title="That didn't load"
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
              <LoadingSpinner size="lg" />
            </div>
          ),
        )
      ) : tab === "albums" ? (
        besideLead(
          <ProfileAlbums
            userId={user.id}
            isOwnProfile={isOwnProfile}
            name={displayName}
          />,
        )
      ) : (
        <ProfileGallery
          key={tab}
          kind={tab === "suggestions" ? "uploads" : tab}
          userId={user.id}
          viewer={viewer}
          isOwnProfile={isOwnProfile}
          name={displayName}
          lead={lead}
          initialPage={
            tab === "uploads" || tab === "suggestions" ? initialUploads : null
          }
        />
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
  lead,
  initialPage,
}: {
  kind: "uploads" | "likes" | "mentions";
  userId: string;
  viewer: Viewer;
  isOwnProfile: boolean;
  name: string;
  lead: ReactNode;
  initialPage: LibraryPage | null;
}) {
  const [page, setPage] = useState(initialPage);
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
    if (!initialPage) load();
  }, [load, initialPage]);

  if (failed) {
    return (
      <div className="px-1 sm:px-2">
        {lead}
        <EmptyState
          title="The photos didn't load"
          action={<Button onClick={load}>Try again</Button>}
        />
      </div>
    );
  }
  if (!page) {
    return (
      <div className="px-1 sm:px-2">
        {lead}
        <div className="flex h-64 items-center justify-center">
          <LoadingSpinner size="lg" />
        </div>
      </div>
    );
  }

  const empties = {
    uploads: {
      title: "No uploads yet",
      description: isOwnProfile
        ? "Join an album and add some!"
        : `${name} hasn't added any.`,
    },
    likes: {
      title: "No likes yet",
      description: isOwnProfile
        ? "Go like something."
        : `${name} hasn't liked any.`,
    },
    mentions: {
      title: isOwnProfile ? "No photos of you yet" : "Nothing here yet",
      description: isOwnProfile
        ? "Scan your face and we'll look, or get someone to tag you."
        : `Nobody has tagged ${name}.`,
    },
  } as const;

  return (
    <PhotoLibrary
      initialItems={page.items}
      initialCursor={page.nextCursor}
      scope={scope}
      viewer={viewer}
      lead={lead}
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
      <div className="flex h-40 items-center justify-center">
        <LoadingSpinner size="lg" />
      </div>
    );
  }
  if (albums.length === 0) {
    return (
      <EmptyState
        title="No albums yet"
        description={
          isOwnProfile
            ? "Join one and it'll be here."
            : `${name} hasn't joined any.`
        }
      />
    );
  }
  return (
    <PocketGrid>
      {albums.map((album) => (
        <li key={album.id}>
          <AlbumPocket
            href={`/events/${album.slug}`}
            name={album.name}
            meta={albumMeta(album)}
            previews={
              album.cover
                ? [
                    {
                      src: album.cover,
                      ratio: album.coverRatio,
                      blurDataURL: album.coverBlurDataURL,
                    },
                  ]
                : []
            }
            locked={album.visibility !== "public"}
          />
        </li>
      ))}
    </PocketGrid>
  );
}

/** Everything about your account that isn't the photos. */
function ProfileMenu({
  onPanel,
  onExport,
  onDelete,
}: {
  onPanel: (panel: Exclude<Panel, null>) => void;
  onExport: () => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", onEscape);
    return () => {
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("keydown", onEscape);
    };
  }, [open]);
  const items = [
    {
      label: "Privacy",
      icon: IconShieldCheck,
      run: () => onPanel("privacy"),
    },
    {
      label: "My blurs",
      icon: IconEyeOff,
      run: () => onPanel("blur"),
    },
    { label: "My reports", icon: IconFlag, run: () => onPanel("reports") },
    { label: "Export my data", icon: IconDownload, run: onExport },
    { label: "Delete my account", icon: IconTrash, run: onDelete },
  ];
  return (
    <div ref={ref} className="relative">
      <Button aria-expanded={open} onClick={() => setOpen(!open)}>
        <IconDots size={18} stroke={3} />
        More
      </Button>
      {open ? (
        <div className="menu animate-pop absolute left-0 top-12 z-50 w-60 origin-top-left sm:left-auto sm:right-0 sm:origin-top-right rounded-panel bg-raised p-2 text-ink shadow-[0_24px_60px_-8px_rgb(0_0_0/0.85)]">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                setOpen(false);
                item.run();
              }}
              className="flex w-full items-center gap-3 rounded-ctl px-3 py-2.5 text-left text-[15px] font-semibold hover:bg-hover"
            >
              <item.icon size={19} stroke={2.25} className="text-ink-2" />
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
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
  const size = 18;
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

  const cls = "inline-flex items-center gap-1.5 text-sm font-medium";
  return (
    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
      {items.map((item) =>
        item.href ? (
          <a
            key={item.key}
            href={
              item.href.startsWith("http") ? item.href : `https://${item.href}`
            }
            target="_blank"
            rel="noopener noreferrer"
            className={`${cls} hover:underline hover:decoration-2 hover:underline-offset-4`}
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
