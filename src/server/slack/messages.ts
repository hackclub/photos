import { APP_URL } from "@/lib/constants";
import type { slackNotificationQueue } from "@/server/db/schema";
import type { SlackBlock } from "./api";

const MAX_LINKS = 10;

/** What a message needs later, as it was when it happened. */
export type Details = {
  eventName?: string;
  eventSlug?: string;
  actorName?: string;
  actorHandle?: string | null;
  actorSlackId?: string | null;
  mediaFilename?: string;
  commentPreview?: string;
};
export type QueuedNotification = Omit<
  typeof slackNotificationQueue.$inferSelect,
  "metadata"
> & { metadata: Details | null };

/** Nobody gets to ping a channel through a name, a file or a comment. */
export const sanitize = (text: string) =>
  text
    .replace(/\p{Cc}/gu, "")
    .replace(/<[!@#][^>]*>/g, "[redacted]")
    .replace(/@(here|channel|everyone)\b/gi, "[redacted]")
    .replace(/[<>@]/g, "")
    .replace(/&/g, "&amp;");

const link = (text: string, path: string) =>
  `<${APP_URL}${path}|${sanitize(text)}>`;

const albumPath = ({ metadata, eventId }: QueuedNotification) =>
  `/events/${encodeURIComponent(metadata?.eventSlug ?? eventId ?? "")}`;

const album = (row: QueuedNotification) =>
  link(row.metadata?.eventName ?? "an album", albumPath(row));

const photo = (row: QueuedNotification) =>
  link(
    row.metadata?.mediaFilename ?? "photo",
    `${albumPath(row)}${row.mediaId ? `?photo=${row.mediaId}` : ""}`,
  );

const profile = ({ metadata, actorUserId }: QueuedNotification) =>
  link(
    metadata?.actorName ?? "Someone",
    `/users/${encodeURIComponent(metadata?.actorHandle ?? actorUserId ?? "")}`,
  );

const person = (row: QueuedNotification) =>
  row.metadata?.actorSlackId ? `<@${row.metadata.actorSlackId}>` : profile(row);

const howMany = (count: number, noun: string) =>
  count === 1
    ? `a ${noun}`
    : count > MAX_LINKS
      ? `${count} ${noun}s`
      : `several ${noun}s`;

function linkedPhotos(rows: QueuedNotification[]) {
  const links = [...new Set(rows.map(photo))];
  if (rows.length === 1) return links[0];
  const text = howMany(rows.length, "photo");
  return rows.length > MAX_LINKS ? text : `${text}: ${links.join(" ")}`;
}

const section = (text: string): SlackBlock => ({
  type: "section",
  text: { type: "mrkdwn", text },
});

const VERBS: Record<string, string> = {
  mention: ":ms-2-busts-in-silhouette: {who} tagged you in",
  comment_on_upload: ":ms-speech-bubble: {who} commented on",
  comment_on_mention: ":ms-speech-bubble: {who} commented on",
  reply_to_comment: ":ms-speech-bubble: {who} replied to you on",
  like_on_upload: ":blahaj-heart: {who} liked",
  like_on_mention: ":blahaj-heart: {who} liked",
  comment_like: ":blahaj-heart: {who} liked your comment on",
};

export function personalMessage(rows: QueuedNotification[]): SlackBlock[] {
  const who = new Intl.ListFormat("en").format(
    [...new Set(rows.map(person))].slice(0, 3),
  );
  const start = VERBS[rows[0].category].replace("{who}", () => who);
  return [
    section(`${start} ${linkedPhotos(rows)} in ${album(rows[0])}`),
    {
      type: "context",
      elements: [
        {
          type: "mrkdwn",
          text: "Batched after 10 quiet minutes. Change this from the app home.",
        },
      ],
    },
  ];
}

export function feedMessage(rows: QueuedNotification[]): SlackBlock[] {
  const [first] = rows;
  const who = profile(first);
  const where = album(first);
  const photos = howMany(rows.length, "photo");
  const preview = rows.length === 1 && first.metadata?.commentPreview?.trim();
  const quote = preview ? `: “${sanitize(preview)}”` : "";
  const text: Record<string, string> = {
    feed_upload: `:ms-camera: ${who} just uploaded ${linkedPhotos(rows)} to ${where}`,
    feed_comment: `:ms-speech-bubble: ${who} commented on ${photos} in ${where}${quote}`,
    feed_mention: `:ms-2-busts-in-silhouette: ${who} tagged people in ${photos} from ${where}`,
    feed_like: `:blahaj-heart: ${who} liked ${photos} from ${where}`,
    feed_comment_like: `:blahaj-heart: ${who} liked ${howMany(rows.length, "comment")} in ${where}${quote}`,
  };
  return [section(text[first.category])];
}
