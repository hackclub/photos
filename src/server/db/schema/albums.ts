import {
  boolean,
  doublePrecision,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { belongsTo, id, now, pointsTo, timestamps } from "./columns";
import { visibilityEnum } from "./enums";
import { users } from "./users";

/** Folders, to the people who use the site. */
export const series = pgTable("series", {
  id: id(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  description: text("description"),
  bannerS3Key: text("banner_s3_key"),
  visibility: visibilityEnum("visibility").notNull().default("auth_required"),
  createdById: uuid("created_by_id")
    .notNull()
    .references(() => users.id),
  ...timestamps(),
});

/** Albums, to the people who use the site. */
export const events = pgTable(
  "events",
  {
    id: id(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    description: text("description"),
    bannerS3Key: text("banner_s3_key"),
    seriesId: pointsTo("series_id", () => series.id),
    visibility: visibilityEnum("visibility").notNull().default("auth_required"),
    allowPublicSharing: boolean("allow_public_sharing").notNull().default(true),
    requiresInvite: boolean("requires_invite").notNull().default(false),
    inviteCode: text("invite_code").unique(),
    eventDate: timestamp("event_date"),
    location: text("location"),
    locationCity: text("location_city"),
    locationCountry: text("location_country"),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    createdById: uuid("created_by_id")
      .notNull()
      .references(() => users.id),
    ...timestamps(),
  },
  (t) => [
    index("events_visibility_idx").on(t.visibility),
    index("events_created_by_created_at_idx").on(
      t.createdById,
      t.createdAt.desc(),
    ),
  ],
);

export const eventParticipants = pgTable(
  "event_participants",
  {
    id: id(),
    eventId: belongsTo("event_id", () => events.id),
    userId: belongsTo("user_id", () => users.id),
    joinedAt: now("joined_at"),
  },
  (t) => [
    index("event_participants_user_joined_at_idx").on(
      t.userId,
      t.joinedAt.desc(),
    ),
    uniqueIndex("event_participants_event_user_key").on(t.eventId, t.userId),
  ],
);

export const eventAdmins = pgTable(
  "event_admins",
  {
    id: id(),
    eventId: belongsTo("event_id", () => events.id),
    userId: belongsTo("user_id", () => users.id),
    grantedAt: now("granted_at"),
  },
  (t) => [
    index("event_admins_user_event_idx").on(t.userId, t.eventId),
    uniqueIndex("event_admins_event_user_key").on(t.eventId, t.userId),
  ],
);

export const seriesAdmins = pgTable(
  "series_admins",
  {
    id: id(),
    seriesId: belongsTo("series_id", () => series.id),
    userId: belongsTo("user_id", () => users.id),
    grantedAt: now("granted_at"),
  },
  (t) => [
    index("series_admins_user_series_idx").on(t.userId, t.seriesId),
    uniqueIndex("series_admins_series_user_key").on(t.seriesId, t.userId),
  ],
);

/** For people who don't have an account yet, by Slack ID. */
const pendingGrant = () => ({
  id: id(),
  slackId: text("slack_id").notNull(),
  grantedById: belongsTo("granted_by_id", () => users.id),
  grantedAt: now("granted_at"),
  claimedById: pointsTo("claimed_by_id", () => users.id),
  claimedAt: timestamp("claimed_at"),
});

export const pendingSeriesAdmins = pgTable("pending_series_admins", {
  ...pendingGrant(),
  seriesId: belongsTo("series_id", () => series.id),
});

export const pendingEventAdmins = pgTable("pending_event_admins", {
  ...pendingGrant(),
  eventId: belongsTo("event_id", () => events.id),
});
