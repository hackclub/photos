"use client";

import {
  IconDots,
  IconFlag,
  IconHeart,
  IconHeartFilled,
  IconTrash,
  IconUserEdit,
  IconX,
} from "@tabler/icons-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  deleteMedia,
  getMediaExifData,
  updateMediaCaption,
} from "@/app/actions/media";
import {
  addMention,
  confirmFaceSuggestion,
  getMediaMentions,
  rejectFaceSuggestion,
  removeMention,
} from "@/app/actions/mentions";
import {
  createComment,
  deleteComment,
  getMediaComments,
  toggleCommentLike,
} from "@/app/actions/social";
import { searchUsers } from "@/app/actions/users";
import ChangeOwnerModal from "@/components/media/ChangeOwnerModal";
import ReportModal from "@/components/media/ReportModal";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import UserAvatar from "@/components/ui/UserAvatar";
import { cn } from "@/lib/cn";
import {
  formatAperture,
  formatExposureTime,
  formatFocalLength,
  formatISO,
} from "@/lib/media/exif";
import type { PublicUser } from "@/lib/user-display";
import { toPublicUser } from "@/lib/user-display";
import type { MediaItem } from "@/types/media";
import { mediaDate } from "./layout";

const MiniMap = dynamic(() => import("@/components/map/MiniMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-40 w-full items-center justify-center rounded-ctl bg-raised">
      <LoadingSpinner label="Loading map…" />
    </div>
  ),
});

type Viewer = { id: string; isAdmin: boolean } | null;

// ---------------------------------------------------------------- menu ----
export function LightboxMenu({
  item,
  viewer,
  onDeleted,
  onMessage,
  onPatched,
}: {
  item: MediaItem;
  viewer: Viewer;
  onDeleted: () => void;
  onMessage: (message: string) => void;
  onPatched: (patch: Partial<MediaItem>) => void;
}) {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [report, setReport] = useState(false);
  const [owner, setOwner] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) {
        setOpen(false);
        setConfirming(false);
      }
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [open]);

  const remove = async () => {
    setBusy(true);
    const result = await deleteMedia(item.id);
    setBusy(false);
    if (result && "success" in result && !result.success) {
      onMessage("Couldn't delete this photo");
      return;
    }
    setOpen(false);
    onDeleted();
  };

  const entries = [
    viewer
      ? {
          key: "report",
          label: "Report",
          icon: <IconFlag size={17} stroke={1.6} />,
          run: () => {
            setOpen(false);
            setReport(true);
          },
        }
      : null,
    viewer?.isAdmin
      ? {
          key: "owner",
          label: "Change owner",
          icon: <IconUserEdit size={17} stroke={1.6} />,
          run: () => {
            setOpen(false);
            setOwner(true);
          },
        }
      : null,
  ].filter(Boolean) as {
    key: string;
    label: string;
    icon: React.ReactNode;
    run: () => void;
  }[];

  if (entries.length === 0 && !item.canDelete) return null;

  return (
    <div ref={ref} className="relative" data-no-gesture>
      <button
        type="button"
        aria-label="More actions"
        onClick={() => setOpen((value) => !value)}
        className={cn(
          "inline-flex size-10 items-center justify-center rounded-full text-white/90 transition-colors hover:bg-white/12 hover:text-white",
          open && "bg-white/15",
        )}
      >
        <IconDots size={21} stroke={1.75} />
      </button>
      {open ? (
        <div className="absolute right-0 top-11 z-50 w-52 overflow-hidden rounded-panel border border-line-strong bg-raised py-1 shadow-2xl">
          {entries.map((entry) => (
            <button
              key={entry.key}
              type="button"
              onClick={entry.run}
              className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm text-ink hover:bg-hover"
            >
              {entry.icon}
              {entry.label}
            </button>
          ))}
          {item.canDelete ? (
            confirming ? (
              <div className="border-t border-line p-2">
                <p className="px-1 pb-2 text-xs text-ink-2">
                  Delete this{" "}
                  {item.mimeType.startsWith("video/") ? "video" : "photo"} for
                  good?
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={remove}
                    className="h-8 flex-1 rounded-ctl bg-red-600 text-[13px] font-medium text-white hover:bg-red-500 disabled:opacity-60"
                  >
                    {busy ? (
                      <LoadingSpinner size="sm" label="Deleting…" />
                    ) : (
                      "Delete"
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirming(false)}
                    className="h-8 flex-1 rounded-ctl bg-hover text-[13px] text-ink"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirming(true)}
                className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm text-red-400 hover:bg-hover"
              >
                <IconTrash size={17} stroke={1.6} />
                Delete
              </button>
            )
          ) : null}
        </div>
      ) : null}
      {report ? (
        <ReportModal
          mediaId={item.id}
          isOpen={report}
          onClose={() => setReport(false)}
        />
      ) : null}
      {owner ? (
        <ChangeOwnerModal
          isOpen={owner}
          mediaIds={[item.id]}
          onClose={() => setOwner(false)}
          onComplete={() => {
            setOwner(false);
            onPatched({});
            onMessage("Owner updated");
          }}
        />
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- panel ---
type Exif = Record<string, unknown>;
type Comment = {
  id: string;
  content: string;
  createdAt: string | Date;
  user: PublicUser;
  likeCount: number;
  hasLiked: boolean;
  replies?: Comment[];
};

function num(value: unknown) {
  return typeof value === "number" ? value : undefined;
}
function str(value: unknown) {
  return typeof value === "string" && value ? value : undefined;
}

function Section({
  title,
  children,
}: {
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="border-t border-line px-5 py-4 first:border-t-0">
      {title ? (
        <h3 className="mb-3 text-xs font-medium uppercase tracking-wider text-ink-3">
          {title}
        </h3>
      ) : null}
      {children}
    </section>
  );
}

function Row({ label, value }: { label: string; value?: React.ReactNode }) {
  if (!value) return null;
  return (
    <div className="flex items-baseline justify-between gap-4 py-1 text-sm">
      <dt className="shrink-0 text-ink-3">{label}</dt>
      <dd className="min-w-0 truncate text-right text-ink">{value}</dd>
    </div>
  );
}

export function LightboxInfo({
  item,
  viewer,
  onClose,
  onPatched,
}: {
  item: MediaItem;
  viewer: Viewer;
  onClose: () => void;
  onPatched: (patch: Partial<MediaItem>) => void;
}) {
  const [exif, setExif] = useState<Exif | null>(null);
  const canEdit = Boolean(
    viewer && (item.canDelete || viewer.id === item.uploadedBy.id),
  );

  useEffect(() => {
    let cancelled = false;
    void getMediaExifData(item.id).then((result) => {
      if (!cancelled && result.success) setExif(result.exifData);
    });
    return () => {
      cancelled = true;
    };
  }, [item.id]);

  const date = mediaDate(item);
  const camera = [
    str(exif?.Make ?? exif?.make),
    str(exif?.Model ?? exif?.model),
  ]
    .filter(Boolean)
    .join(" ");
  const settings = [
    formatAperture(num(exif?.FNumber ?? exif?.fNumber)),
    formatExposureTime(num(exif?.ExposureTime ?? exif?.exposureTime)),
    formatFocalLength(num(exif?.FocalLength ?? exif?.focalLength)),
    formatISO(num(exif?.ISO ?? exif?.iso)),
  ]
    .filter((part) => part && part !== "N/A")
    .join("  ·  ");
  const lat = item.latitude ?? num(exif?.gpsLatitude) ?? null;
  const lng = item.longitude ?? num(exif?.gpsLongitude) ?? null;

  return (
    <div className="pb-8">
      <div className="sticky top-0 z-10 flex h-14 items-center justify-between border-b border-line bg-surface px-5">
        <h2 className="text-sm font-medium">Info</h2>
        <button
          type="button"
          aria-label="Close info"
          onClick={onClose}
          className="-mr-2 inline-flex size-9 items-center justify-center rounded-full text-ink-2 hover:bg-raised hover:text-ink"
        >
          <IconX size={18} stroke={1.75} />
        </button>
      </div>

      <Caption item={item} canEdit={canEdit} onPatched={onPatched} />

      <Section title="Details">
        <dl>
          <Row
            label="Taken"
            value={new Intl.DateTimeFormat("en-US", {
              dateStyle: "medium",
              timeStyle: "short",
              timeZone: "UTC",
            }).format(date)}
          />
          <Row label="File" value={item.filename} />
          <Row
            label="Size"
            value={
              item.width && item.height
                ? `${item.width} × ${item.height}`
                : undefined
            }
          />
          <Row label="Camera" value={camera || undefined} />
          <Row label="Lens" value={str(exif?.LensModel ?? exif?.lensModel)} />
          <Row label="Exposure" value={settings || undefined} />
          <Row
            label="Album"
            value={
              item.event ? (
                <Link
                  href={`/events/${item.event.slug}`}
                  className="text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink"
                >
                  {item.event.name}
                </Link>
              ) : undefined
            }
          />
          <Row
            label="Uploaded by"
            value={
              <Link
                href={`/users/${item.uploadedBy.handle || item.uploadedBy.id}`}
                className="inline-flex items-center gap-2 text-ink hover:underline"
              >
                <UserAvatar
                  user={item.uploadedBy}
                  size="xs"
                  className="!size-5"
                />
                {item.uploadedBy.name}
              </Link>
            }
          />
        </dl>
      </Section>

      {lat != null && lng != null ? (
        <Section title="Location">
          <MiniMap
            lat={lat}
            lng={lng}
            className="h-40 w-full overflow-hidden rounded-ctl"
          />
        </Section>
      ) : null}

      <People item={item} viewer={viewer} canEdit={canEdit} />
      <Comments item={item} viewer={viewer} />
    </div>
  );
}

// ------------------------------------------------------------- caption ----
function Caption({
  item,
  canEdit,
  onPatched,
}: {
  item: MediaItem;
  canEdit: boolean;
  onPatched: (patch: Partial<MediaItem>) => void;
}) {
  const [value, setValue] = useState(item.caption ?? "");
  const [saving, setSaving] = useState(false);
  const dirty = value.trim() !== (item.caption ?? "");

  if (!canEdit && !item.caption) return null;
  return (
    <Section>
      {canEdit ? (
        <>
          <textarea
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder="Add a caption"
            rows={2}
            maxLength={500}
            className="w-full resize-none rounded-ctl border border-line bg-canvas px-3 py-2 text-sm text-ink placeholder:text-ink-3 focus:border-line-strong"
          />
          {dirty ? (
            <div className="mt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setValue(item.caption ?? "")}
                className="h-8 rounded-ctl px-3 text-[13px] text-ink-2 hover:bg-raised"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  const result = await updateMediaCaption(
                    item.id,
                    value.trim(),
                  );
                  setSaving(false);
                  if (result.success)
                    onPatched({ caption: value.trim() || null });
                }}
                className="h-8 rounded-ctl bg-accent px-3 text-[13px] font-medium text-white hover:bg-accent-hover disabled:opacity-60"
              >
                {saving ? <LoadingSpinner size="sm" label="Saving…" /> : "Save"}
              </button>
            </div>
          ) : null}
        </>
      ) : (
        <p className="text-sm text-ink">{item.caption}</p>
      )}
    </Section>
  );
}

// ------------------------------------------------------ face suggestion ---
// -------------------------------------------------------------- people ----
function People({
  item,
  viewer,
  canEdit,
}: {
  item: MediaItem;
  viewer: Viewer;
  canEdit: boolean;
}) {
  const [people, setPeople] = useState<PublicUser[]>([]);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PublicUser[]>([]);
  const [suggestion, setSuggestion] = useState<{
    id: string;
    user: PublicUser;
  } | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const result = await getMediaMentions(item.id);
    if (result.success && result.mentions) {
      setPeople(result.mentions);
      setSuggestion(
        result.suggestion
          ? {
              id: result.suggestion.id,
              user: toPublicUser(result.suggestion.user),
            }
          : null,
      );
    }
  }, [item.id]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: load per photo
  useEffect(() => {
    void load();
  }, [item.id]);

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      const result = await searchUsers(query.trim());
      if (result.success && result.users) setResults(result.users);
    }, 200);
    return () => clearTimeout(timer);
  }, [query]);

  if (people.length === 0 && !viewer) return null;
  return (
    <Section title="People">
      <ul className="flex flex-wrap gap-2">
        {suggestion && viewer ? (
          <li>
            <button
              type="button"
              onClick={() => setReviewing((value) => !value)}
              aria-expanded={reviewing}
              className="flex min-h-9 items-center gap-2 rounded-full border border-dashed border-blue-400 py-1 pl-1 pr-3 text-[13px] text-blue-400 hover:bg-blue-400/10"
            >
              <UserAvatar
                user={suggestion.user}
                size="xs"
                className="!size-6"
              />
              {suggestion.user.name} · suggested
            </button>
          </li>
        ) : null}
        {people.map((person) => (
          <li
            key={person.id}
            className="flex items-center gap-2 rounded-full bg-raised py-1 pl-1 pr-3 text-[13px]"
          >
            <UserAvatar user={person} size="xs" className="!size-6" />
            <Link
              href={`/users/${person.handle || person.id}`}
              className="hover:underline"
            >
              {person.name}
            </Link>
            {canEdit || viewer?.id === person.id ? (
              <button
                type="button"
                aria-label={`Remove ${person.name}`}
                onClick={async () => {
                  const result = await removeMention(item.id, person.id);
                  if (result.success) void load();
                }}
                className="-mr-1 text-ink-3 hover:text-ink"
              >
                <IconX size={13} />
              </button>
            ) : null}
          </li>
        ))}
        {viewer && !adding ? (
          <li>
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="rounded-full border border-dashed border-line-strong px-3 py-1.5 text-[13px] text-ink-2 hover:text-ink"
            >
              Add person
            </button>
          </li>
        ) : null}
      </ul>
      {reviewing && suggestion ? (
        <div className="mt-3">
          <p className="text-xs leading-5 text-ink-2">
            Only you can review this match. Accepting adds you to this photo’s
            People.
          </p>
          <div className="mt-2 flex gap-2">
            {busy ? <LoadingSpinner size="sm" /> : null}
            {[true, false].map((accept) => (
              <button
                key={String(accept)}
                type="button"
                disabled={busy}
                className="min-h-9 rounded-ctl bg-raised px-3 text-sm text-ink hover:bg-hover disabled:opacity-50"
                onClick={async () => {
                  setBusy(true);
                  setError(null);
                  try {
                    const result = accept
                      ? await confirmFaceSuggestion(suggestion.id)
                      : await rejectFaceSuggestion(suggestion.id);
                    if (result.success) {
                      setReviewing(false);
                      await load();
                    } else
                      setError(result.error || "Couldn't review this match.");
                  } catch {
                    setError("Couldn't review this match. Try again.");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {accept ? "Accept match" : "Not me"}
              </button>
            ))}
          </div>
          {error ? (
            <p role="alert" className="mt-2 text-xs text-red-400">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
      {adding ? (
        <div className="mt-3">
          <input
            // biome-ignore lint/a11y/noAutofocus: opened by an explicit click
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by handle"
            className="h-9 w-full rounded-ctl border border-line bg-canvas px-3 text-sm placeholder:text-ink-3 focus:border-line-strong"
          />
          {results.length > 0 ? (
            <ul className="mt-1 overflow-hidden rounded-ctl border border-line">
              {results.map((user) => (
                <li key={user.id}>
                  <button
                    type="button"
                    onClick={async () => {
                      const result = await addMention(item.id, user.id);
                      if (result.success) {
                        setAdding(false);
                        setQuery("");
                        void load();
                      }
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-raised"
                  >
                    <UserAvatar user={user} size="xs" className="!size-6" />
                    {user.name}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </Section>
  );
}

// ------------------------------------------------------------ comments ----
function timeAgo(value: string | Date) {
  const seconds = Math.max(1, (Date.now() - new Date(value).getTime()) / 1000);
  const units: [number, string][] = [
    [60, "s"],
    [60, "m"],
    [24, "h"],
    [7, "d"],
    [4.35, "w"],
    [12, "mo"],
  ];
  let amount = seconds;
  for (const [step, unit] of units) {
    if (amount < step) return `${Math.floor(amount)}${unit}`;
    amount /= step;
  }
  return `${Math.floor(amount)}y`;
}

function Comments({ item, viewer }: { item: MediaItem; viewer: Viewer }) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);

  const load = useCallback(async () => {
    const result = await getMediaComments(item.id);
    if (result.success && result.comments) {
      setComments(result.comments as unknown as Comment[]);
    }
    setLoaded(true);
  }, [item.id]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: load per photo
  useEffect(() => {
    void load();
  }, [item.id]);

  const post = async () => {
    const content = draft.trim();
    if (!content) return;
    setPosting(true);
    const result = await createComment(item.id, content, replyTo ?? undefined);
    setPosting(false);
    if (result.success) {
      setDraft("");
      setReplyTo(null);
      void load();
    }
  };

  const renderComment = (comment: Comment, nested = false) => (
    <li key={comment.id} className={cn("flex gap-3", nested && "ml-9 mt-3")}>
      <UserAvatar user={comment.user} size="xs" className="!size-6 mt-0.5" />
      <div className="min-w-0 flex-1">
        <p className="text-[13px]">
          <span className="font-medium text-ink">{comment.user.name}</span>{" "}
          <span className="text-ink-3">{timeAgo(comment.createdAt)}</span>
        </p>
        <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-ink">
          {comment.content}
        </p>
        <div className="mt-1 flex items-center gap-3 text-xs text-ink-3">
          <button
            type="button"
            onClick={async () => {
              if (!viewer) return;
              await toggleCommentLike(comment.id);
              void load();
            }}
            className="inline-flex items-center gap-1 hover:text-ink"
          >
            {comment.hasLiked ? (
              <IconHeartFilled size={13} className="text-accent" />
            ) : (
              <IconHeart size={13} />
            )}
            {comment.likeCount > 0 ? comment.likeCount : null}
          </button>
          {viewer && !nested ? (
            <button
              type="button"
              onClick={() => setReplyTo(comment.id)}
              className="hover:text-ink"
            >
              Reply
            </button>
          ) : null}
          {viewer && (viewer.isAdmin || viewer.id === comment.user.id) ? (
            <button
              type="button"
              onClick={async () => {
                await deleteComment(comment.id);
                void load();
              }}
              className="hover:text-red-400"
            >
              Delete
            </button>
          ) : null}
        </div>
        {comment.replies?.length ? (
          <ul>
            {[...comment.replies].reverse().map((r) => renderComment(r, true))}
          </ul>
        ) : null}
      </div>
    </li>
  );

  return (
    <Section title="Comments">
      {loaded && comments.length === 0 ? (
        <p className="mb-3 text-sm text-ink-3">No comments yet.</p>
      ) : null}
      <ul className="space-y-4">
        {comments.map((comment) => renderComment(comment))}
      </ul>
      {viewer ? (
        <div className="mt-4">
          {replyTo ? (
            <p className="mb-1.5 text-xs text-ink-3">
              Replying…{" "}
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                className="text-ink-2 underline"
              >
                cancel
              </button>
            </p>
          ) : null}
          <div className="flex items-end gap-2">
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void post();
                }
              }}
              rows={1}
              placeholder="Add a comment"
              maxLength={1000}
              className="min-h-9 flex-1 resize-none rounded-ctl border border-line bg-canvas px-3 py-2 text-sm placeholder:text-ink-3 focus:border-line-strong"
            />
            <button
              type="button"
              disabled={posting || !draft.trim()}
              onClick={post}
              className="h-9 rounded-ctl bg-accent px-3.5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-40"
            >
              Post
            </button>
          </div>
        </div>
      ) : (
        <p className="mt-3 text-sm text-ink-3">Sign in to comment.</p>
      )}
    </Section>
  );
}
