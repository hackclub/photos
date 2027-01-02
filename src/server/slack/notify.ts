import { eq } from "drizzle-orm";
import { getUserDisplayName } from "@/lib/user-display";
import { inBackground } from "@/server/background";
import { db } from "@/server/db";
import { media, mediaComments, mediaMentions, users } from "@/server/db/schema";
import { logger } from "@/server/logger";
import { push } from "@/server/push";
import { type PersonalCategory, pickRecipients } from "./preferences";
import { enqueue } from "./queue";

const FEED_CHANNEL = process.env.SLACK_PHOTOS_FEED_CHANNEL_ID || "#photos-feed";

type FeedCategory =
  | "feed_upload"
  | "feed_comment"
  | "feed_mention"
  | "feed_like"
  | "feed_comment_like";

type Happening = {
  actorId: string;
  mediaId: string;
  actionKey: string;
  comment?: { id: string; content: string };
  people?: [userId: string, category: PersonalCategory][];
  feed: FeedCategory;
  /** Only tell the feed when somebody else was told as well. */
  feedFollowsPeople?: boolean;
};

async function tell(happening: Happening) {
  const { actorId, mediaId, actionKey, comment, people = [], feed } = happening;
  const [item, actor] = await Promise.all([
    db.query.media.findFirst({
      where: eq(media.id, mediaId),
      columns: { eventId: true, filename: true, blurStatus: true },
      with: {
        event: { columns: { name: true, slug: true, visibility: true } },
      },
    }),
    db.query.users.findFirst({
      where: eq(users.id, actorId),
      columns: { handle: true, preferredName: true, slackId: true },
    }),
  ]);
  if (!item || !actor) return;
  const shared = {
    actorUserId: actorId,
    eventId: item.eventId,
    mediaId,
    commentId: comment?.id,
    metadata: {
      eventName: item.event.name,
      eventSlug: item.event.slug,
      actorName: getUserDisplayName(actor),
      actorHandle: actor.handle,
      actorSlackId: actor.slackId,
      mediaFilename: item.filename,
      commentPreview: comment?.content.slice(0, 140),
    },
  };
  const recipients = await pickRecipients(
    people.filter(([userId]) => userId !== actorId),
  );
  for (const [recipientUserId, category] of recipients) {
    await enqueue({ ...shared, recipientUserId, category, actionKey });
  }
  // Slack waits for a quiet moment. A phone hears it right away.
  await push([...recipients], {
    actor: getUserDisplayName(actor),
    album: item.event.name,
    mediaId,
    comment: comment?.content,
  }).catch((error) => logger.error("Sending to phones failed", error));
  if (happening.feedFollowsPeople && recipients.size === 0) return;
  if (item.event.visibility === "unlisted" || item.blurStatus) return;
  await enqueue({
    ...shared,
    channelId: FEED_CHANNEL,
    category: feed,
    actionKey: `${feed}:${actorId}`,
  });
}

async function peopleIn(mediaId: string, category: PersonalCategory) {
  const rows = await db.query.mediaMentions.findMany({
    where: eq(mediaMentions.mediaId, mediaId),
    columns: { userId: true },
  });
  return rows.map(({ userId }): [string, PersonalCategory] => [
    userId,
    category,
  ]);
}

const findComment = (id: string) =>
  db.query.mediaComments.findFirst({
    where: eq(mediaComments.id, id),
    with: { media: { columns: { uploadedById: true } } },
  });

/** Each of these returns right away. Slack never holds anyone up. */
export const notify = {
  upload: (mediaId: string, actorId: string) =>
    inBackground("Notifying about an upload", () =>
      tell({ actorId, mediaId, actionKey: "uploaded", feed: "feed_upload" }),
    ),

  mention: (mediaId: string, userId: string, actorId: string) =>
    inBackground("Notifying about a tag", () =>
      tell({
        actorId,
        mediaId,
        actionKey: "tagged_you",
        people: [[userId, "mention"]],
        feed: "feed_mention",
        feedFollowsPeople: true,
      }),
    ),

  mediaLike: (mediaId: string, actorId: string) =>
    inBackground("Notifying about a like", async () => {
      const item = await db.query.media.findFirst({
        where: eq(media.id, mediaId),
        columns: { uploadedById: true },
      });
      if (!item) return;
      await tell({
        actorId,
        mediaId,
        actionKey: "liked_photo",
        people: [
          [item.uploadedById, "like_on_upload"],
          ...(await peopleIn(mediaId, "like_on_mention")),
        ],
        feed: "feed_like",
      });
    }),

  comment: (commentId: string) =>
    inBackground("Notifying about a comment", async () => {
      const comment = await findComment(commentId);
      if (!comment) return;
      const parent = comment.parentCommentId
        ? await findComment(comment.parentCommentId)
        : null;
      await tell({
        actorId: comment.userId,
        mediaId: comment.mediaId,
        actionKey: "commented",
        comment,
        people: [
          ...(parent
            ? [
                [parent.userId, "reply_to_comment"] as [
                  string,
                  "reply_to_comment",
                ],
              ]
            : []),
          [comment.media.uploadedById, "comment_on_upload"],
          ...(await peopleIn(comment.mediaId, "comment_on_mention")),
        ],
        feed: "feed_comment",
      });
    }),

  commentLike: (commentId: string, actorId: string) =>
    inBackground("Notifying about a comment like", async () => {
      const comment = await findComment(commentId);
      if (!comment) return;
      await tell({
        actorId,
        mediaId: comment.mediaId,
        actionKey: "liked_comment",
        comment,
        people: [[comment.userId, "comment_like"]],
        feed: "feed_comment_like",
      });
    }),
};
