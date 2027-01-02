import { eq, inArray } from "drizzle-orm";
import { db } from "@/server/db";
import { slackNotificationPreferences, users } from "@/server/db/schema";
import { callSlack, type SlackBlock } from "./api";

const CATEGORIES = [
  {
    key: "mention",
    label: "Tagged in photos",
    description: "When someone tags you in photos. Off by default.",
    byDefault: false,
  },
  {
    key: "comment_on_upload",
    label: "Comments on your uploads",
    description: "When someone comments on a photo you uploaded.",
    byDefault: true,
  },
  {
    key: "comment_on_mention",
    label: "Comments on photos you are in",
    description: "When someone comments on a photo you were tagged in.",
    byDefault: true,
  },
  {
    key: "reply_to_comment",
    label: "Replies to your comments",
    description: "When someone replies to a comment you wrote.",
    byDefault: true,
  },
  {
    key: "like_on_upload",
    label: "Likes on your uploads",
    description: "When someone likes a photo you uploaded.",
    byDefault: true,
  },
  {
    key: "like_on_mention",
    label: "Likes on photos you are in",
    description:
      "When someone likes a photo you were tagged in. Off by default.",
    byDefault: false,
  },
  {
    key: "comment_like",
    label: "Likes on your comments",
    description: "When someone likes a comment you wrote.",
    byDefault: true,
  },
] as const;

export type PersonalCategory = (typeof CATEGORIES)[number]["key"];

const isCategory = (value: unknown): value is PersonalCategory =>
  CATEGORIES.some((category) => category.key === value);

async function choicesOf(userIds: string[]) {
  const rows = userIds.length
    ? await db.query.slackNotificationPreferences.findMany({
        where: inArray(slackNotificationPreferences.userId, userIds),
      })
    : [];
  const chosen = new Map(
    rows.map((row) => [`${row.userId}:${row.category}`, row.enabled]),
  );
  return (userId: string, { key, byDefault }: (typeof CATEGORIES)[number]) =>
    chosen.get(`${userId}:${key}`) ?? byDefault;
}

export async function pickRecipients(
  candidates: [userId: string, category: PersonalCategory][],
) {
  const wants = await choicesOf([...new Set(candidates.map(([id]) => id))]);
  const picked = new Map<string, PersonalCategory>();
  for (const [userId, key] of candidates) {
    const category = CATEGORIES.find((item) => item.key === key);
    if (category && !picked.has(userId) && wants(userId, category)) {
      picked.set(userId, key);
    }
  }
  return picked;
}

const userBySlackId = (slackId: string) =>
  db.query.users.findFirst({
    where: eq(users.slackId, slackId),
    columns: { id: true },
  });

export async function publishHome(slackId: string) {
  const user = await userBySlackId(slackId);
  const wants = await choicesOf(user ? [user.id] : []);
  const text = (type: string, value: string) => ({ type, text: value });
  const blocks: SlackBlock[] = [
    { type: "header", text: text("plain_text", "Photos notifications") },
    {
      type: "section",
      text: text(
        "mrkdwn",
        ":bell: Photos waits until nothing related to you has happened for *10 minutes*, then sends one short summary. Feed posts are also grouped, and private or unlisted albums are never posted.",
      ),
    },
    { type: "divider" },
    ...CATEGORIES.map((category) => {
      const on = { text: text("plain_text", "On"), value: category.key };
      return {
        type: "section",
        block_id: category.key,
        text: text("mrkdwn", `*${category.label}*\n${category.description}`),
        accessory: {
          type: "checkboxes",
          action_id: "slack_notification_toggle",
          // Slack refuses an empty list here.
          ...(wants(user?.id ?? "", category) ? { initial_options: [on] } : {}),
          options: [on],
        },
      };
    }),
  ];
  await callSlack("views.publish", {
    user_id: slackId,
    view: { type: "home", blocks },
  });
}

export async function getPreferences(userId: string) {
  const wants = await choicesOf([userId]);
  return CATEGORIES.map((category) => ({
    key: category.key,
    label: category.label,
    enabled: wants(userId, category),
  }));
}

export async function setSlackPreference(
  slackId: string,
  category: unknown,
  enabled: boolean,
) {
  const user = await userBySlackId(slackId);
  if (user) await setPreference(user.id, category, enabled);
}

export async function setPreference(
  userId: string,
  category: unknown,
  enabled: boolean,
) {
  if (!isCategory(category)) return;
  const updatedAt = new Date();
  await db
    .insert(slackNotificationPreferences)
    .values({ userId, category, enabled, updatedAt })
    .onConflictDoUpdate({
      target: [
        slackNotificationPreferences.userId,
        slackNotificationPreferences.category,
      ],
      set: { enabled, updatedAt },
    });
}
