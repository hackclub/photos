import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { events } from "./albums";
import { belongsTo, id, now, pointsTo, timestamps } from "./columns";
import {
  slackNotificationCategoryEnum,
  slackNotificationStatusEnum,
} from "./enums";
import { media, mediaComments } from "./media";
import { users } from "./users";

export const jobLeases = pgTable("job_leases", {
  name: text("name").primaryKey(),
  owner: text("owner").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
});

export const rateLimitBuckets = pgTable(
  "rate_limit_buckets",
  {
    key: text("key").primaryKey(),
    count: integer("count").notNull().default(1),
    expiresAt: timestamp("expires_at").notNull(),
  },
  (t) => [index("rate_limit_buckets_expires_at_idx").on(t.expiresAt)],
);

export const multipartUploadSessions = pgTable(
  "multipart_upload_sessions",
  {
    s3Key: text("s3_key").notNull(),
    uploadId: text("upload_id").notNull(),
    userId: belongsTo("user_id", () => users.id),
    eventId: belongsTo("event_id", () => events.id),
    completedAt: timestamp("completed_at"),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: now("created_at"),
  },
  (t) => [
    primaryKey({ columns: [t.s3Key, t.uploadId] }),
    index("multipart_upload_sessions_expires_at_idx").on(t.expiresAt),
  ],
);

export const slackNotificationQueue = pgTable(
  "slack_notification_queue",
  {
    id: id(),
    recipientUserId: uuid("recipient_user_id").references(() => users.id, {
      onDelete: "cascade",
    }),
    channelId: text("channel_id"),
    category: slackNotificationCategoryEnum("category").notNull(),
    actionKey: text("action_key").notNull(),
    actorUserId: pointsTo("actor_user_id", () => users.id),
    eventId: uuid("event_id").references(() => events.id, {
      onDelete: "cascade",
    }),
    mediaId: uuid("media_id").references(() => media.id, {
      onDelete: "cascade",
    }),
    commentId: uuid("comment_id").references(() => mediaComments.id, {
      onDelete: "cascade",
    }),
    metadata: jsonb("metadata"),
    status: slackNotificationStatusEnum("status").notNull().default("pending"),
    scheduledFor: timestamp("scheduled_for").notNull(),
    ...timestamps(),
    sentAt: timestamp("sent_at"),
    error: text("error"),
  },
  (t) => [
    index("slack_notification_queue_due_idx").on(t.status, t.scheduledFor),
    index("slack_notification_queue_recipient_batch_idx").on(
      t.recipientUserId,
      t.category,
      t.actionKey,
      t.status,
    ),
    index("slack_notification_queue_channel_batch_idx").on(
      t.channelId,
      t.category,
      t.actionKey,
      t.status,
    ),
  ],
);

/** A file in a zip that's being made. */
export type StoredZipFile = {
  id: string;
  key: string;
  /** Its place in the zip. */
  path: string;
  date: number;
  size: number;
  etag?: string;
  /** We wrote it just for this, so it goes when the zip is done. */
  ours?: boolean;
};

/**
 * Zips of an album or an export. Rows aren't deleted along with an album or a
 * person: whoever removes the row has to remove the file from storage first.
 */
export const zipBuilds = pgTable(
  "zip_builds",
  {
    id: id(),
    /** The same photos give the same fingerprint, so they share a zip. */
    fingerprint: text("fingerprint").notNull().unique(),
    eventId: pointsTo("event_id", () => events.id),
    /** Only for exports. */
    userId: pointsTo("user_id", () => users.id),
    s3Key: text("s3_key").notNull().unique(),
    uploadId: text("upload_id"),
    files: jsonb("files").$type<StoredZipFile[]>().notNull(),
    missing: jsonb("missing").$type<string[]>().notNull().default([]),
    partBytes: integer("part_bytes"),
    bytes: bigint("bytes", { mode: "number" }),
    status: text("status")
      .$type<"building" | "ready" | "failed">()
      .notNull()
      .default("building"),
    createdAt: now("created_at"),
    readyAt: timestamp("ready_at"),
    expiresAt: timestamp("expires_at").notNull(),
  },
  (t) => [index("zip_builds_expires_at_idx").on(t.expiresAt)],
);

export const zipPieces = pgTable(
  "zip_pieces",
  {
    buildId: uuid("build_id")
      .notNull()
      .references(() => zipBuilds.id, { onDelete: "cascade" }),
    n: integer("n").notNull(),
    fromPart: integer("from_part").notNull(),
    toPart: integer("to_part").notNull(),
    last: boolean("last").notNull().default(false),
    done: boolean("done").notNull().default(false),
    tries: integer("tries").notNull().default(0),
    leaseUntil: timestamp("lease_until", { withTimezone: true }),
    etags: jsonb("etags").$type<Record<string, string>>(),
    crcs: jsonb("crcs").$type<Record<string, number>>(),
  },
  (t) => ({ pk: primaryKey({ columns: [t.buildId, t.n] }) }),
);
