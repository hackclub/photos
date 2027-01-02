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
import { profileOf } from "@/components/layout/nav";
import { useViewer } from "@/components/layout/viewer-provider";
import { Avatar } from "@/components/ui/avatar";
import { IconButton } from "@/components/ui/button";
import { Problem } from "@/components/ui/field";
import { GrowingText } from "@/components/ui/growing-text";
import {
  createComment,
  deleteComment,
  setCommentLike,
} from "@/features/lightbox/actions";
import {
  type Comment,
  changePhotoInfo,
  type Info,
  loadPhotoInfo,
} from "@/features/lightbox/lib/photo-info";
import { cn } from "@/lib/cn";
import { plainError } from "@/lib/plain-error";
import { timeAgo } from "@/lib/time";

type Edit = (comment: Comment) => Comment | null;

const edited = (list: Comment[], id: string, edit: Edit): Comment[] =>
  list.flatMap((one) =>
    one.id === id
      ? (edit(one) ?? [])
      : { ...one, replies: edited(one.replies, id, edit) },
  );
const editComment = (mediaId: string, id: string, edit: Edit) =>
  changePhotoInfo(mediaId, (info) => ({
    ...info,
    comments: edited(info.comments, id, edit),
  }));

const flipLike = (one: Comment): Comment => ({
  ...one,
  hasLiked: !one.hasLiked,
  likeCount: Math.max(0, one.likeCount + (one.hasLiked ? -1 : 1)),
});

/** What people said, like a chat: oldest first, yours on the right. */
export function CommentList({
  mediaId,
  info,
  onReply,
}: {
  mediaId: string;
  info: Info;
  onReply: (comment: Comment) => void;
}) {
  if (info.comments.length === 0) return null;
  return (
    <section aria-label="Comments" className="px-5 pb-3">
      <ul className="space-y-1.5">
        {info.comments.toReversed().map((comment) => (
          <li key={comment.key ?? comment.id} className="space-y-1.5">
            <Bubble
              comment={comment}
              mediaId={mediaId}
              onReply={() => onReply(comment)}
            />
            {comment.replies.length > 0 ? (
              <ul className="space-y-1.5 pl-9">
                {comment.replies.toReversed().map((reply) => (
                  <li key={reply.key ?? reply.id}>
                    <Bubble
                      comment={reply}
                      mediaId={mediaId}
                      onReply={() => onReply(comment)}
                    />
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Bubble({
  comment,
  mediaId,
  onReply,
}: {
  comment: Comment;
  mediaId: string;
  onReply: () => void;
}) {
  const viewer = useViewer();
  const { id, user, hasLiked, likeCount } = comment;
  const mine = user.id === viewer?.id;

  const like = async () => {
    if (!viewer || comment.sending) return;
    editComment(mediaId, id, flipLike);
    const result = await setCommentLike(id, !hasLiked).catch(() => null);
    if (!result?.success) editComment(mediaId, id, flipLike);
  };
  const remove = async () => {
    editComment(mediaId, id, () => null);
    const result = await deleteComment(id).catch(() => null);
    if (!result?.success) loadPhotoInfo(mediaId, true);
  };

  return (
    <>
      <div className={cn("flex items-end gap-2", mine && "flex-row-reverse")}>
        {mine ? null : (
          <Link
            href={profileOf(user)}
            aria-label={user.name}
            className="shrink-0"
          >
            <Avatar user={user} size="sm" />
          </Link>
        )}
        <div
          onDoubleClick={() => !hasLiked && void like()}
          className={cn(
            "bubble min-w-0 max-w-[80%] select-text whitespace-pre-wrap rounded-[20px] px-3.5 py-2 text-[15px] leading-snug [overflow-wrap:anywhere]",
            mine
              ? "rounded-br-md bg-ink text-outline [--from:100%]"
              : "rounded-bl-md bg-raised text-ink [--from:0%]",
            comment.sending && "opacity-60",
          )}
        >
          {mine ? null : (
            <span className="block text-[13px] font-bold">{user.name}</span>
          )}
          {comment.content}
        </div>
      </div>
      <div
        className={cn(
          "flex h-8 items-center text-[13px] font-semibold text-ink-3 [&>button]:h-full [&>button]:px-1.5",
          mine ? "justify-end pr-1" : "pl-11",
        )}
      >
        <span>{timeAgo(comment.createdAt)}</span>
        <button
          type="button"
          aria-label={hasLiked ? "Unlike" : "Like"}
          disabled={!viewer}
          onClick={like}
          className="flex items-center gap-1 hover:text-ink"
        >
          {hasLiked ? (
            <span className="heart-pop">
              <IconHeartFilled size={15} className="text-hc-red" />
            </span>
          ) : (
            <IconHeart size={15} stroke={2.5} />
          )}
          {likeCount || null}
        </button>
        {viewer ? (
          <button type="button" onClick={onReply} className="hover:text-ink">
            Reply
          </button>
        ) : null}
        {mine || viewer?.isGlobalAdmin ? (
          <button type="button" onClick={remove} className="hover:text-danger">
            Delete
          </button>
        ) : null}
      </div>
    </>
  );
}

/** Stays at the bottom of the panel, where your thumb is. */
export function Composer({
  mediaId,
  replyTo,
  onReplyDone,
  onSent,
}: {
  mediaId: string;
  replyTo: Comment | null;
  onReplyDone: () => void;
  onSent: () => void;
}) {
  const viewer = useViewer();
  const pathname = usePathname();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (!viewer) {
    const back = new URLSearchParams({
      callbackUrl: `${pathname}?photo=${mediaId}`,
    });
    return (
      <Link
        href={`/auth/signin?${back}`}
        className="flex h-11 items-center justify-center rounded-full bg-raised text-[15px] font-semibold hover:bg-hover"
      >
        Sign in to comment
      </Link>
    );
  }

  const send = async () => {
    const content = draft.trim();
    if (!content) return;
    const id = `new-${Date.now()}`;
    const mine: Comment = {
      id,
      key: id,
      content,
      createdAt: new Date().toISOString(),
      user: viewer,
      likeCount: 0,
      hasLiked: false,
      replies: [],
      sending: true,
    };
    // It's in the chat before the server has heard of it.
    if (replyTo) {
      editComment(mediaId, replyTo.id, (one) => ({
        ...one,
        replies: [mine, ...one.replies],
      }));
    } else {
      changePhotoInfo(mediaId, (info) => ({
        ...info,
        comments: [mine, ...info.comments],
      }));
    }
    setDraft("");
    setError(null);
    onReplyDone();
    onSent();
    const result = await createComment(mediaId, content, replyTo?.id).catch(
      () => null,
    );
    const saved = result?.comment;
    editComment(mediaId, id, (one) =>
      saved ? { ...one, id: saved.id, sending: false } : null,
    );
    if (saved) return;
    setDraft((now) => now || content);
    setError(plainError(result?.error));
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <Problem className="mb-2 mt-0 px-3">{error}</Problem>
      {replyTo ? (
        <div className="animate-rise mb-1.5 flex items-center gap-2 pl-3.5 text-sm text-ink-2">
          <p className="min-w-0 flex-1 truncate">
            <span className="font-bold text-ink">{replyTo.user.name}</span>{" "}
            {replyTo.content}
          </p>
          <IconButton
            label="Don't reply"
            onClick={onReplyDone}
            className="size-8"
          >
            <IconX size={16} stroke={3} />
          </IconButton>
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
              // Only out of the box, not out of the photo.
              event.preventDefault();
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
