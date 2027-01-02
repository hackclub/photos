import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { events } from "./albums";
import { belongsTo, id, now, pointsTo, timestamps } from "./columns";
import {
  blurRequestSourceEnum,
  blurRequestStatusEnum,
  reportStatusEnum,
  shareTypeEnum,
} from "./enums";
import { faceScans, mediaFaceDetections } from "./faces";
import { apiKeys, users } from "./users";

export const media = pgTable(
  "media",
  {
    id: id(),
    eventId: belongsTo("event_id", () => events.id),
    uploadedById: uuid("uploaded_by_id")
      .notNull()
      .references(() => users.id),
    /** What people get to see. After a blur, that's the blurred copy. */
    s3Key: text("s3_key").notNull(),
    s3Url: text("s3_url").notNull(),
    thumbnailS3Key: text("thumbnail_s3_key"),
    originalS3Key: text("original_s3_key"),
    originalThumbnailS3Key: text("original_thumbnail_s3_key"),
    blurredS3Key: text("blurred_s3_key"),
    blurredThumbnailS3Key: text("blurred_thumbnail_s3_key"),
    blurStatus: blurRequestStatusEnum("blur_status"),
    filename: text("filename").notNull(),
    mimeType: text("mime_type").notNull(),
    fileSize: bigint("file_size", { mode: "number" }).notNull(),
    width: integer("width"),
    height: integer("height"),
    duration: doublePrecision("duration"),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    exifData: jsonb("exif_data").$type<Record<string, unknown>>(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    globalAdminOnlyDelete: boolean("global_admin_only_delete")
      .notNull()
      .default(false),
    takenAt: timestamp("taken_at"),
    caption: text("caption"),
    apiKeyId: pointsTo("api_key_id", (): AnyPgColumn => apiKeys.id),
    uploadedAt: now("uploaded_at"),
  },
  (t) => [
    index("media_event_uploaded_at_idx").on(t.eventId, t.uploadedAt.desc()),
    index("media_uploaded_at_idx").on(t.uploadedAt),
    index("media_timeline_idx").on(
      sql`coalesce(${t.takenAt}, ${t.uploadedAt}) desc`,
      t.id.desc().nullsFirst(),
    ),
    index("media_event_timeline_idx").on(
      t.eventId,
      sql`coalesce(${t.takenAt}, ${t.uploadedAt}) desc`,
      t.id.desc().nullsFirst(),
    ),
    index("media_uploaded_by_id_idx").on(t.uploadedById),
    index("media_api_key_id_idx").on(t.apiKeyId),
  ],
);

/** Photos of people who don't have an account yet. */
export const pendingMediaOwnership = pgTable("pending_media_ownership", {
  id: id(),
  mediaId: belongsTo("media_id", () => media.id),
  slackId: text("slack_id"),
  hackclubId: text("hackclub_id"),
  showPlaceholder: boolean("show_placeholder").notNull().default(false),
  previousOwnerId: pointsTo("previous_owner_id", () => users.id),
  createdById: belongsTo("created_by_id", () => users.id),
  createdAt: now("created_at"),
  resolvedAt: timestamp("resolved_at"),
  resolvedById: pointsTo("resolved_by_id", () => users.id),
});

export const mediaLikes = pgTable(
  "media_likes",
  {
    id: id(),
    mediaId: belongsTo("media_id", () => media.id),
    userId: belongsTo("user_id", () => users.id),
    createdAt: now("created_at"),
  },
  (t) => [
    uniqueIndex("media_likes_media_user_key").on(t.mediaId, t.userId),
    index("media_likes_user_created_idx").on(t.userId, t.createdAt.desc()),
    index("media_likes_created_idx").on(t.createdAt),
  ],
);

export const mediaComments = pgTable(
  "media_comments",
  {
    id: id(),
    mediaId: belongsTo("media_id", () => media.id),
    userId: belongsTo("user_id", () => users.id),
    parentCommentId: uuid("parent_comment_id").references(
      (): AnyPgColumn => mediaComments.id,
      { onDelete: "cascade" },
    ),
    content: text("content").notNull(),
    ...timestamps(),
  },
  (t) => [
    index("media_comments_media_created_at_idx").on(
      t.mediaId,
      t.createdAt.desc(),
    ),
    index("media_comments_created_idx").on(t.createdAt),
  ],
);

export const commentLikes = pgTable(
  "comment_likes",
  {
    id: id(),
    commentId: belongsTo("comment_id", () => mediaComments.id),
    userId: belongsTo("user_id", () => users.id),
    createdAt: now("created_at"),
  },
  (t) => [
    uniqueIndex("comment_likes_comment_user_key").on(t.commentId, t.userId),
  ],
);

export const mediaMentions = pgTable(
  "media_mentions",
  {
    mediaId: belongsTo("media_id", () => media.id),
    userId: belongsTo("user_id", () => users.id),
    createdAt: now("created_at"),
  },
  (t) => [
    primaryKey({ columns: [t.mediaId, t.userId] }),
    index("media_mentions_user_created_idx").on(t.userId, t.createdAt.desc()),
    index("media_mentions_created_idx").on(t.createdAt),
  ],
);

export const tags = pgTable("tags", {
  id: id(),
  name: text("name").notNull().unique(),
  color: text("color").default("blue"),
  createdAt: now("created_at"),
});

export const mediaTags = pgTable(
  "media_tags",
  {
    mediaId: belongsTo("media_id", () => media.id),
    tagId: belongsTo("tag_id", () => tags.id),
  },
  (t) => [primaryKey({ columns: [t.mediaId, t.tagId] })],
);

export const shareLinks = pgTable("share_links", {
  token: text("token").primaryKey(),
  mediaId: belongsTo("media_id", () => media.id),
  createdById: belongsTo("created_by_id", () => users.id),
  type: shareTypeEnum("type").notNull().default("view"),
  views: integer("views").notNull().default(0),
  isRevoked: boolean("is_revoked").notNull().default(false),
  createdAt: now("created_at"),
});

export const reports = pgTable("reports", {
  id: id(),
  mediaId: belongsTo("media_id", () => media.id),
  reporterId: belongsTo("reporter_id", () => users.id),
  reason: text("reason").notNull(),
  status: reportStatusEnum("status").notNull().default("pending"),
  resolvedAt: timestamp("resolved_at"),
  resolvedById: uuid("resolved_by_id").references(() => users.id),
  resolutionNotes: text("resolution_notes"),
  ...timestamps(),
});

export const blurRequests = pgTable(
  "blur_requests",
  {
    id: id(),
    mediaId: belongsTo("media_id", () => media.id),
    requesterId: belongsTo("requester_id", () => users.id),
    status: blurRequestStatusEnum("status").notNull().default("pending"),
    source: blurRequestSourceEnum("source").notNull().default("manual"),
    faceScanId: pointsTo("face_scan_id", () => faceScans.id),
    faceDetectionId: pointsTo(
      "face_detection_id",
      (): AnyPgColumn => mediaFaceDetections.id,
    ),
    /** Fractions of the photo. */
    regions: jsonb("regions")
      .$type<{ x: number; y: number; width: number; height: number }[]>()
      .notNull(),
    blurredS3Key: text("blurred_s3_key").notNull(),
    blurredThumbnailS3Key: text("blurred_thumbnail_s3_key"),
    resolvedAt: timestamp("resolved_at"),
    resolvedById: uuid("resolved_by_id").references(() => users.id),
    resolutionNotes: text("resolution_notes"),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("blur_requests_active_requester_media_idx")
      .on(t.requesterId, t.mediaId)
      .where(sql`${t.status} in ('pending', 'approved')`),
  ],
);
