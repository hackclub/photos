import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  doublePrecision,
  index,
  integer,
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
  faceAlgorithmEnum,
  faceIndexStatusEnum,
  faceJobStatusEnum,
  faceMatchStatusEnum,
} from "./enums";
import { media } from "./media";
import { users } from "./users";

const model = () => ({
  algorithm: faceAlgorithmEnum("algorithm").notNull().default("accurate"),
  modelVersion: text("model_version").notNull().default("roc-3.15.0"),
});

/** One row, with the id "global". */
export const faceSystemSettings = pgTable("face_system_settings", {
  id: text("id").primaryKey().default("global"),
  scanNewUploads: boolean("scan_new_uploads").notNull().default(true),
  autoSuggestions: boolean("auto_suggestions").notNull().default(true),
  paused: boolean("paused").notNull().default(false),
  algorithm: faceAlgorithmEnum("algorithm").notNull().default("accurate"),
  maxFaces: integer("max_faces").notNull().default(300),
  suggestionThreshold: doublePrecision("suggestion_threshold")
    .notNull()
    .default(0.5),
  blurThreshold: doublePrecision("blur_threshold").notNull().default(0.82),
  updatedAt: now("updated_at"),
});

export const facePrivacyPreferences = pgTable("face_privacy_preferences", {
  userId: belongsTo("user_id", () => users.id).primaryKey(),
  matchingEnabled: boolean("matching_enabled").notNull().default(false),
  autoSuggestionsEnabled: boolean("auto_suggestions_enabled")
    .notNull()
    .default(true),
  hideProfile: boolean("hide_profile").notNull().default(false),
  hideMentions: boolean("hide_mentions").notNull().default(false),
  hideAiSuggestions: boolean("hide_ai_suggestions").notNull().default(true),
  consentedAt: timestamp("consented_at"),
  revokedAt: timestamp("revoked_at"),
  updatedAt: now("updated_at"),
});

export const faceScans = pgTable(
  "face_scans",
  {
    id: id(),
    userId: belongsTo("user_id", () => users.id),
    status: faceJobStatusEnum("status").notNull().default("queued"),
    isActive: boolean("is_active").notNull().default(false),
    highQuality: boolean("high_quality").notNull().default(false),
    ...model(),
    templateEncrypted: text("template_encrypted"),
    quality: doublePrecision("quality"),
    spoof: doublePrecision("spoof"),
    spoofQuality: doublePrecision("spoof_quality"),
    error: text("error"),
    completedAt: timestamp("completed_at"),
    ...timestamps(),
  },
  (t) => [
    index("face_scans_user_created_at_idx").on(t.userId, t.createdAt.desc()),
    uniqueIndex("face_scans_active_user_idx")
      .on(t.userId)
      .where(sql`${t.isActive} = true`),
  ],
);

export const eventFaceIndexes = pgTable(
  "event_face_indexes",
  {
    eventId: belongsTo("event_id", () => events.id).primaryKey(),
    enabled: boolean("enabled").notNull().default(false),
    status: faceIndexStatusEnum("status").notNull().default("disabled"),
    galleryId: text("gallery_id"),
    ...model(),
    /** Goes up with every rebuild, so late jobs of the last one are ignored. */
    revision: integer("revision").notNull().default(1),
    maxFaces: integer("max_faces").notNull().default(300),
    minQuality: doublePrecision("min_quality"),
    suggestionThreshold: doublePrecision("suggestion_threshold")
      .notNull()
      .default(0.62),
    blurThreshold: doublePrecision("blur_threshold").notNull().default(0.82),
    requestedAt: timestamp("requested_at"),
    startedAt: timestamp("started_at"),
    indexedAt: timestamp("indexed_at"),
    lastError: text("last_error"),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("event_face_indexes_gallery_idx").on(t.galleryId),
    index("event_face_indexes_status_idx").on(t.status, t.updatedAt),
  ],
);

export const mediaFaceScans = pgTable(
  "media_face_scans",
  {
    mediaId: belongsTo("media_id", (): AnyPgColumn => media.id).primaryKey(),
    status: faceJobStatusEnum("status").notNull().default("queued"),
    eventIndexRevision: integer("event_index_revision").notNull().default(1),
    ...model(),
    sourceS3Key: text("source_s3_key").notNull(),
    workerJobId: text("worker_job_id"),
    attemptCount: integer("attempt_count").notNull().default(0),
    lastError: text("last_error"),
    startedAt: timestamp("started_at"),
    completedAt: timestamp("completed_at"),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("media_face_scans_worker_job_idx").on(t.workerJobId),
    index("media_face_scans_status_idx").on(t.status, t.updatedAt),
  ],
);

export const mediaFaceDetections = pgTable(
  "media_face_detections",
  {
    id: id(),
    mediaId: belongsTo("media_id", () => mediaFaceScans.mediaId),
    faceIndex: integer("face_index").notNull(),
    /** The top left corner and the size, as fractions of the photo. */
    boxX: doublePrecision("box_x").notNull(),
    boxY: doublePrecision("box_y").notNull(),
    boxWidth: doublePrecision("box_width").notNull(),
    boxHeight: doublePrecision("box_height").notNull(),
    rotation: doublePrecision("rotation"),
    confidence: doublePrecision("confidence"),
    quality: doublePrecision("quality"),
    templateEncrypted: text("template_encrypted").notNull(),
    createdAt: now("created_at"),
  },
  (t) => [
    uniqueIndex("media_face_detections_media_face_idx").on(
      t.mediaId,
      t.faceIndex,
    ),
  ],
);

export const faceMatchSuggestions = pgTable(
  "face_match_suggestions",
  {
    id: id(),
    userId: belongsTo("user_id", () => users.id),
    faceScanId: belongsTo("face_scan_id", () => faceScans.id),
    detectionId: belongsTo("detection_id", () => mediaFaceDetections.id),
    mediaId: belongsTo("media_id", (): AnyPgColumn => media.id),
    similarity: doublePrecision("similarity").notNull(),
    status: faceMatchStatusEnum("status").notNull().default("pending"),
    reviewedById: pointsTo("reviewed_by_id", () => users.id),
    reviewedAt: timestamp("reviewed_at"),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("face_match_suggestions_user_detection_idx").on(
      t.userId,
      t.detectionId,
    ),
    index("face_match_suggestions_user_status_idx").on(
      t.userId,
      t.status,
      t.similarity.desc(),
    ),
    index("face_match_suggestions_media_status_idx").on(t.mediaId, t.status),
  ],
);

/** People who want to be blurred in every new photo of an album. */
export const faceBlurSubscriptions = pgTable(
  "face_blur_subscriptions",
  {
    eventId: belongsTo("event_id", () => events.id),
    userId: belongsTo("user_id", () => users.id),
    faceScanId: pointsTo("face_scan_id", () => faceScans.id),
    active: boolean("active").notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    primaryKey({ columns: [t.eventId, t.userId] }),
    index("face_blur_subscriptions_user_active_idx").on(t.userId, t.active),
  ],
);

/** A link that lets a phone scan a face for someone on a computer. */
export const faceCaptureSessions = pgTable(
  "face_capture_sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: belongsTo("user_id", () => users.id),
    eventId: uuid("event_id").references(() => events.id, {
      onDelete: "cascade",
    }),
    eventName: text("event_name"),
    mode: text("mode").$type<"filter" | "blur">().notNull(),
    autoSuggestions: boolean("auto_suggestions").notNull().default(false),
    status: text("status")
      .$type<"created" | "opened" | "processing" | "completed" | "failed">()
      .notNull()
      .default("created"),
    scanId: text("scan_id"),
    error: text("error"),
    lease: text("lease"),
    leaseExpiresAt: timestamp("lease_expires_at"),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: now("created_at"),
  },
  (t) => [index("face_capture_sessions_expires_at_idx").on(t.expiresAt)],
);
