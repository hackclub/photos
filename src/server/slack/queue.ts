import { and, eq, inArray, lt, lte, or } from "drizzle-orm";
import { db } from "@/server/db";
import { slackNotificationQueue as queue, users } from "@/server/db/schema";
import { logger } from "@/server/logger";
import { callSlack } from "./api";
import {
  feedMessage,
  personalMessage,
  type QueuedNotification,
} from "./messages";

const QUIET_MS = 10 * 60_000;
/** Something that's been sending for this long belongs to a server that died. */
const STUCK_MS = 5 * 60_000;

type NewNotification = Pick<
  typeof queue.$inferInsert,
  | "recipientUserId"
  | "channelId"
  | "category"
  | "actionKey"
  | "actorUserId"
  | "eventId"
  | "mediaId"
  | "commentId"
  | "metadata"
>;

/** Everything like it waits along, until it's been quiet for ten minutes. */
export async function enqueue(notification: NewNotification) {
  const scheduledFor = new Date(Date.now() + QUIET_MS);
  const { recipientUserId, channelId, category, actionKey } = notification;
  await db.insert(queue).values({ ...notification, scheduledFor });
  await db
    .update(queue)
    .set({ scheduledFor, updatedAt: new Date() })
    .where(
      and(
        eq(queue.status, "pending"),
        eq(queue.category, category),
        eq(queue.actionKey, actionKey),
        recipientUserId
          ? eq(queue.recipientUserId, recipientUserId)
          : eq(queue.channelId, channelId ?? ""),
      ),
    );
}

async function channelFor({ channelId, recipientUserId }: QueuedNotification) {
  if (channelId) return channelId;
  const user = await db.query.users.findFirst({
    where: eq(users.id, recipientUserId ?? ""),
    columns: { slackId: true },
  });
  if (!user?.slackId) throw new Error("No Slack account to send this to");
  const { channel } = await callSlack<{ channel: { id: string } }>(
    "conversations.open",
    { users: user.slackId },
  );
  return channel.id;
}

async function send(rows: QueuedNotification[]) {
  const isFeed = rows[0].channelId !== null;
  await callSlack("chat.postMessage", {
    channel: await channelFor(rows[0]),
    text: isFeed ? "Photos feed update" : "Photos notification",
    unfurl_links: false,
    unfurl_media: false,
    blocks: isFeed ? feedMessage(rows) : personalMessage(rows),
  });
}

export async function flushNotifications(limit = 1000) {
  const now = new Date();
  const ready = or(
    eq(queue.status, "pending"),
    and(
      eq(queue.status, "sending"),
      lt(queue.updatedAt, new Date(now.getTime() - STUCK_MS)),
    ),
  );
  const due = await db.query.slackNotificationQueue.findMany({
    where: and(ready, lte(queue.scheduledFor, now)),
    orderBy: [queue.scheduledFor],
    limit,
  });
  const batches = Map.groupBy(
    due as QueuedNotification[],
    ({ recipientUserId, channelId, category, actionKey }) =>
      [recipientUserId, channelId, category, actionKey].join("|"),
  );
  let sent = 0;
  for (const rows of batches.values()) {
    const mine = inArray(
      queue.id,
      rows.map((row) => row.id),
    );
    const update = (values: Partial<typeof queue.$inferInsert>) =>
      db
        .update(queue)
        .set({ ...values, updatedAt: new Date() })
        .where(mine);
    await update({ status: "sending" });
    try {
      await send(rows);
      await update({ status: "sent", sentAt: new Date() });
      sent++;
    } catch (error) {
      logger.error("Sending a Slack notification failed", error);
      await update({
        status: "failed",
        error: error instanceof Error ? error.message : "Unknown error",
      });
    }
  }
  return { batches: batches.size, sent };
}
