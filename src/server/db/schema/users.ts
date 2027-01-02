import {
  type AnyPgColumn,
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
import { belongsTo, id, now, pointsTo, timestamps } from "./columns";
import {
  auditActionEnum,
  exportStatusEnum,
  slackNotificationCategoryEnum,
  userMigrationModeEnum,
} from "./enums";

export const users = pgTable("users", {
  id: id(),
  hackclubId: text("hackclub_id").notNull().unique(),
  email: text("email").notNull(),
  name: text("name").notNull(),
  preferredName: text("preferred_name"),
  handle: text("handle").unique(),
  slackId: text("slack_id"),
  verificationStatus: text("verification_status"),
  hcaAccessToken: text("hca_access_token"),
  hcaRefreshToken: text("hca_refresh_token"),
  bio: text("bio"),
  socialLinks: jsonb("social_links").$type<Record<string, string>>(),
  isGlobalAdmin: boolean("is_global_admin").notNull().default(false),
  storageLimit: bigint("storage_limit", { mode: "number" })
    .notNull()
    .default(53687091200),
  isBanned: boolean("is_banned").notNull().default(false),
  bannedAt: timestamp("banned_at"),
  bannedById: uuid("banned_by_id").references((): AnyPgColumn => users.id),
  banReason: text("ban_reason"),
  migratedToUserId: pointsTo(
    "migrated_to_user_id",
    (): AnyPgColumn => users.id,
  ),
  migrationMode: userMigrationModeEnum("migration_mode"),
  migrationMessage: text("migration_message"),
  deletedAt: timestamp("deleted_at"),
  faceNudgedAt: timestamp("face_nudged_at"),
  ...timestamps(),
});

export const apiKeys = pgTable("api_keys", {
  id: id(),
  /** A hash. The key itself is shown once. */
  key: text("key").notNull().unique(),
  userId: belongsTo("user_id", () => users.id),
  name: text("name"),
  note: text("note"),
  lastUsedAt: timestamp("last_used_at"),
  rateLimitWindowStart: timestamp("rate_limit_window_start"),
  rateLimitRequestCount: integer("rate_limit_request_count").default(0),
  isRevoked: boolean("is_revoked").notNull().default(false),
  canUpload: boolean("can_upload").notNull().default(false),
  isAdmin: boolean("is_admin").notNull().default(false),
  createdAt: now("created_at"),
});

/** Phones with the app that are signed in. Deleting a row signs one out. */
export const appSessions = pgTable(
  "app_sessions",
  {
    id: id(),
    /** A hash. The token itself only exists on the phone. */
    token: text("token").notNull().unique(),
    userId: belongsTo("user_id", () => users.id),
    device: text("device").notNull(),
    pushToken: text("push_token").unique(),
    /** Apps run from Xcode get their messages from another server. */
    pushSandbox: boolean("push_sandbox").notNull().default(false),
    lastUsedAt: now("last_used_at"),
    createdAt: now("created_at"),
  },
  (t) => [index("app_sessions_user_idx").on(t.userId)],
);

export const dataExports = pgTable("data_exports", {
  id: id(),
  userId: belongsTo("user_id", () => users.id),
  status: exportStatusEnum("status").notNull().default("pending"),
  s3Key: text("s3_key"),
  createdAt: now("created_at"),
  completedAt: timestamp("completed_at"),
});

export const auditLogs = pgTable("audit_logs", {
  id: id(),
  userId: belongsTo("user_id", () => users.id),
  action: auditActionEnum("action").notNull(),
  resourceType: text("resource_type").notNull(),
  resourceId: text("resource_id"),
  details: jsonb("details").$type<Record<string, unknown>>(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  createdAt: now("created_at"),
});

export const slackNotificationPreferences = pgTable(
  "slack_notification_preferences",
  {
    userId: belongsTo("user_id", () => users.id),
    category: slackNotificationCategoryEnum("category").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    updatedAt: now("updated_at"),
  },
  (t) => [primaryKey({ columns: [t.userId, t.category] })],
);
