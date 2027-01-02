"use client";

import {
  IconArrowUp,
  IconHeart,
  IconHeartFilled,
  IconX,
} from "@tabler/icons-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/components/layout/auth-provider";
import { GrowingText } from "@/components/ui/growing-text";
import UserAvatar from "@/components/ui/user-avatar";
import {
  changePhotoInfo,
  loadPhotoInfo,
  type PhotoComment,
  type PhotoInfo,
} from "@/features/lightbox/lib/photo-info";
import {
  createComment,
  deleteComment,
  toggleCommentLike,
} from "@/features/lightbox/social-actions";
import { cn } from "@/lib/cn";
import { plainError } from "@/lib/plain-error";

type Viewer = { id: string; isAdmin: boolean } | null;

function timeAgo(value: string) {
  const units: [number, string][] = [
    [60, "s"],
    [60, "m"],
    [24, "h"],
    [7, "d"],
    [4.35, "w"],
    [12, "mo"],
  ];
  let amount = Math.max(1, (Date.now() - new Date(value).getTime()) / 1000);
  if (amount < 60) return "now";
  for (const [step, unit] of units) {
    if (amount < step) return `${Math.floor(amount)}${unit}`;
    amount /= step;
  }
  return `${Math.floor(amount)}y`;
}

const change = (
  list: PhotoComment[],
  id: string,
  edit: (comment: PhotoComment) => PhotoComment | null,
): PhotoComment[] =>
  list.flatMap((one) => {
    if (one.id === id) return edit(one) ?? [];
    return one.replies.length
      ? { ...one, replies: change(one.replies, id, edit) }
      : one;
  });

/** What people said, like a chat: oldest first, yours on the right. */
export function CommentList({
  mediaId,
  info,
  viewer,
  onReply,
}: {
  mediaId: string;
  info: PhotoInfo;
  viewer: Viewer;
  onReply: (comment: PhotoComment) => void;
}) {
  const edit = (
    id: string,
    how: (comment: PhotoComment) => PhotoComment | null,
  ) =>
    changePhotoInfo(mediaId, (now) => ({
      ...now,
      comments: change(now.comments, id, how),
    }));
  const like = async (comment: PhotoComment) => {
    if (!viewer || comment.sending) return;
    const flip = (one: PhotoComment) => ({
      ...one,
      hasLiked: !one.hasLiked,
      likeCount: Math.max(0, one.likeCount + (one.hasLiked ? -1 : 1)),
    });
    edit(comment.id, flip);
    const result = await toggleCommentLike(comment.id).catch(() => null);
    if (!result?.success) edit(comment.id, flip);
  };
  const remove = async (comment: PhotoComment) => {
    edit(comment.id, () => null);
    const result = await deleteComment(comment.id).catch(() => null);
    if (!result?.success) void loadPhotoInfo(mediaId, true);
  };

  const bubble = (comment: PhotoComment, thread: PhotoComment) => {
    const mine = comment.user.id === viewer?.id;
    return (
      <li key={comment.key ?? comment.id}>
        <div className={cn("flex items-end gap-2", mine && "flex-row-reverse")}>
          {mine ? null : (
            <Link
              href={`/users/${comment.user.handle || comment.user.id}`}
              aria-label={comment.user.name}
              className="shrink-0"
            >
              <UserAvatar user={comment.user} size="sm" />
            </Link>
          )}
          <div className="relative min-w-0 max-w-[80%]">
            {/* biome-ignore lint/a11y/noStaticElementInteractions: a shortcut for the heart button right below */}
            <div
              onDoubleClick={() => {
                if (!comment.hasLiked) void like(comment);
              }}
              className={cn(
                "bubble select-text whitespace-pre-wrap rounded-[20px] px-3.5 py-2 text-[15px] leading-snug [overflow-wrap:anywhere]",
                mine
                  ? "rounded-br-md bg-ink text-outline [--from:100%]"
                  : "rounded-bl-md bg-raised text-ink [--from:0%]",
                comment.sending && "opacity-60",
              )}
            >
              {mine ? null : (
                <span className="block text-[13px] font-bold">
                  {comment.user.name}
                </span>
              )}
              {comment.content}
            </div>
          </div>
        </div>
        <div
          className={cn(
            "flex h-8 items-center text-[13px] font-semibold text-ink-3",
            mine ? "justify-end pr-1" : "pl-11",
          )}
        >
          <span>{timeAgo(comment.createdAt)}</span>
          <button
            type="button"
            aria-label={comment.hasLiked ? "Unlike" : "Like"}
            disabled={!viewer}
            onClick={() => void like(comment)}
            className="flex h-full items-center gap-1 px-2 hover:text-ink"
          >
            {comment.hasLiked ? (
              <span className="heart-pop">
                <IconHeartFilled size={15} className="text-hc-red" />
              </span>
            ) : (
              <IconHeart size={15} stroke={2.5} />
            )}
            {comment.likeCount > 0 ? comment.likeCount : null}
          </button>
          {viewer ? (
            <button
              type="button"
              onClick={() => onReply(thread)}
              className="h-full px-1.5 hover:text-ink"
            >
              Reply
            </button>
          ) : null}
          {viewer && (viewer.isAdmin || mine) ? (
            <button
              type="button"
              onClick={() => void remove(comment)}
              className="h-full px-1.5 hover:text-danger"
            >
              Delete
            </button>
          ) : null}
        </div>
      </li>
    );
  };

  if (info.comments.length === 0) return null;
  return (
    <section aria-label="Comments" className="px-5 pb-3">
      <ul className="space-y-1.5">
        {[...info.comments].reverse().flatMap((comment) => [
          bubble(comment, comment),
          comment.replies.length ? (
            <li key={`${comment.key ?? comment.id}-replies`} className="pl-9">
              <ul className="space-y-1.5">
                {[...comment.replies]
                  .reverse()
                  .map((reply) => bubble(reply, comment))}
              </ul>
            </li>
          ) : null,
        ])}
      </ul>
    </section>
  );
}

/** Stays at the bottom of the panel, where your thumb is. */
export function Composer({
  mediaId,
  viewer,
  replyTo,
  onReplyDone,
  onSent,
}: {
  mediaId: string;
  viewer: Viewer;
  replyTo: PhotoComment | null;
  onReplyDone: () => void;
  onSent: () => void;
}) {
  const { user } = useAuth();
  const pathname = usePathname();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");

  if (!viewer) {
    return (
      <Link
        href={`/auth/signin?callbackUrl=${encodeURIComponent(`${pathname}?photo=${mediaId}`)}`}
        className="flex h-11 items-center justify-center rounded-full bg-raised text-[15px] font-semibold hover:bg-hover"
      >
        Sign in to comment
      </Link>
    );
  }

  const send = async () => {
    const content = draft.trim();
    if (!content) return;
    const parent = replyTo;
    const temporary = `new-${Date.now()}`;
    const mine: PhotoComment = {
      id: temporary,
      key: temporary,
      content,
      createdAt: new Date().toISOString(),
      user: {
        id: viewer.id,
        name: user?.handle || "You",
        handle: user?.handle ?? null,
        slackId: user?.slackId ?? null,
        avatarUrl: null,
      },
      likeCount: 0,
      hasLiked: false,
      replies: [],
      sending: true,
    };
    // It's in the chat before the server has heard of it.
    changePhotoInfo(mediaId, (now) => ({
      ...now,
      comments: parent
        ? change(now.comments, parent.id, (one) => ({
            ...one,
            replies: [mine, ...one.replies],
          }))
        : [mine, ...now.comments],
    }));
    setDraft("");
    setError("");
    onReplyDone();
    onSent();
    const result = await createComment(mediaId, content, parent?.id).catch(
      () => null,
    );
    const saved = result?.success ? result.comment : null;
    changePhotoInfo(mediaId, (now) => ({
      ...now,
      comments: change(now.comments, temporary, (one) =>
        saved ? { ...one, id: saved.id, sending: false } : null,
      ),
    }));
    if (!saved) {
      setDraft((now) => now || content);
      setError(plainError(result?.error));
    }
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      {error ? (
        <p role="alert" className="mb-2 px-3 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {replyTo ? (
        <div className="animate-rise mb-1.5 flex items-center gap-2 pl-3.5 text-sm text-ink-2">
          <p className="min-w-0 flex-1 truncate">
            <span className="font-bold text-ink">{replyTo.user.name}</span>{" "}
            {replyTo.content}
          </p>
          <button
            type="button"
            aria-label="Don't reply"
            onClick={onReplyDone}
            className="flex size-8 shrink-0 items-center justify-center rounded-full hover:text-ink"
          >
            <IconX size={16} stroke={3} />
          </button>
        </div>
      ) : null}
      <div className="flex items-end rounded-[26px] border-2 border-transparent bg-raised p-0.5 transition-colors focus-within:bg-hover">
        <GrowingText
          id="photo-comment"
          aria-label="Comment"
          value={draft}
          maxLength={1000}
          placeholder={replyTo ? "Reply" : "Say something"}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              event.currentTarget.blur();
            }
            // On a phone, enter is a new line like in every chat app.
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing &&
              window.matchMedia("(hover: hover)").matches
            ) {
              event.preventDefault();
              void send();
            }
          }}
          className="max-h-32 min-h-10 min-w-0 flex-1 resize-none bg-transparent px-3 py-2 text-base leading-6 placeholder:text-ink-3 focus-visible:outline-none sm:text-[15px]"
        />
        <button
          type="submit"
          aria-label="Send"
          // Keeps the phone keyboard open.
          onPointerDown={(event) => event.preventDefault()}
          disabled={!draft.trim()}
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-ink text-outline transition-[scale,opacity] duration-300 ease-spring disabled:scale-50 disabled:opacity-0"
        >
          <IconArrowUp size={21} stroke={3} />
        </button>
      </div>
    </form>
  );
}
