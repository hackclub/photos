import { pgEnum } from "drizzle-orm/pg-core";

export const visibilityEnum = pgEnum("visibility", [
  "public",
  "auth_required",
  "unlisted",
]);
export const shareTypeEnum = pgEnum("share_type", ["view", "raw"]);
/** Not in use, but dropping a Postgres type isn't worth a migration. */
export const roleEnum = pgEnum("role", ["user", "admin"]);
export const exportStatusEnum = pgEnum("export_status", [
  "pending",
  "processing",
  "completed",
  "failed",
  "cancelled",
]);
export const reportStatusEnum = pgEnum("report_status", [
  "pending",
  "resolved",
  "ignored",
]);
export const blurRequestStatusEnum = pgEnum("blur_request_status", [
  "pending",
  "approved",
  "rejected",
]);
export const blurRequestSourceEnum = pgEnum("blur_request_source", [
  "manual",
  "face",
  "automatic_face",
]);
export const faceAlgorithmEnum = pgEnum("face_algorithm", [
  "fast",
  "accurate",
  "very-accurate",
]);
export const faceJobStatusEnum = pgEnum("face_job_status", [
  "queued",
  "processing",
  "ready",
  "failed",
  "cancelled",
  "skipped",
]);
export const faceIndexStatusEnum = pgEnum("face_index_status", [
  "disabled",
  "queued",
  "indexing",
  "ready",
  "failed",
  "paused",
]);
export const faceMatchStatusEnum = pgEnum("face_match_status", [
  "pending",
  "accepted",
  "rejected",
]);
export const slackNotificationCategoryEnum = pgEnum(
  "slack_notification_category",
  [
    "mention",
    "comment_on_upload",
    "comment_on_mention",
    "reply_to_comment",
    "like_on_upload",
    "like_on_mention",
    "comment_like",
    "feed_upload",
    "feed_comment",
    "feed_mention",
    "feed_like",
    "feed_comment_like",
  ],
);
export const slackNotificationStatusEnum = pgEnum("slack_notification_status", [
  "pending",
  "sending",
  "sent",
  "failed",
]);
export const userMigrationModeEnum = pgEnum("user_migration_mode", [
  "notify",
  "alias",
]);
export const auditActionEnum = pgEnum("audit_action", [
  "create",
  "update",
  "delete",
  "view",
  "download",
  "upload",
  "login",
  "logout",
  "ban",
  "unban",
  "promote",
  "demote",
  "impersonate",
  "join",
  "leave",
  "merge",
]);
