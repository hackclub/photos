import { relations } from "drizzle-orm";
import {
  eventAdmins,
  eventParticipants,
  events,
  pendingEventAdmins,
  pendingSeriesAdmins,
  series,
  seriesAdmins,
} from "./albums";
import {
  eventFaceIndexes,
  faceMatchSuggestions,
  facePrivacyPreferences,
  faceScans,
  mediaFaceDetections,
} from "./faces";
import {
  blurRequests,
  media,
  mediaComments,
  mediaLikes,
  mediaMentions,
  reports,
  shareLinks,
} from "./media";
import { apiKeys, auditLogs, dataExports, users } from "./users";

export const usersRelations = relations(users, ({ one, many }) => ({
  createdSeries: many(series),
  createdEvents: many(events),
  uploadedMedia: many(media),
  eventParticipations: many(eventParticipants),
  seriesAdminRoles: many(seriesAdmins),
  eventAdminRoles: many(eventAdmins),
  mediaLikes: many(mediaLikes),
  mediaComments: many(mediaComments),
  mentions: many(mediaMentions),
  apiKeys: many(apiKeys),
  facePrivacyPreference: one(facePrivacyPreferences),
  faceScans: many(faceScans),
}));

export const seriesRelations = relations(series, ({ one, many }) => ({
  createdBy: one(users, {
    fields: [series.createdById],
    references: [users.id],
  }),
  events: many(events),
  admins: many(seriesAdmins),
  pendingAdmins: many(pendingSeriesAdmins),
}));

export const eventsRelations = relations(events, ({ one, many }) => ({
  series: one(series, { fields: [events.seriesId], references: [series.id] }),
  createdBy: one(users, {
    fields: [events.createdById],
    references: [users.id],
  }),
  media: many(media),
  participants: many(eventParticipants),
  admins: many(eventAdmins),
  pendingAdmins: many(pendingEventAdmins),
  faceIndex: one(eventFaceIndexes),
}));

export const eventParticipantsRelations = relations(
  eventParticipants,
  ({ one }) => ({
    event: one(events, {
      fields: [eventParticipants.eventId],
      references: [events.id],
    }),
    user: one(users, {
      fields: [eventParticipants.userId],
      references: [users.id],
    }),
  }),
);

export const eventAdminsRelations = relations(eventAdmins, ({ one }) => ({
  event: one(events, {
    fields: [eventAdmins.eventId],
    references: [events.id],
  }),
  user: one(users, { fields: [eventAdmins.userId], references: [users.id] }),
}));

export const seriesAdminsRelations = relations(seriesAdmins, ({ one }) => ({
  series: one(series, {
    fields: [seriesAdmins.seriesId],
    references: [series.id],
  }),
  user: one(users, { fields: [seriesAdmins.userId], references: [users.id] }),
}));

export const pendingEventAdminsRelations = relations(
  pendingEventAdmins,
  ({ one }) => ({
    event: one(events, {
      fields: [pendingEventAdmins.eventId],
      references: [events.id],
    }),
  }),
);

export const pendingSeriesAdminsRelations = relations(
  pendingSeriesAdmins,
  ({ one }) => ({
    series: one(series, {
      fields: [pendingSeriesAdmins.seriesId],
      references: [series.id],
    }),
  }),
);

export const mediaRelations = relations(media, ({ one, many }) => ({
  event: one(events, { fields: [media.eventId], references: [events.id] }),
  uploadedBy: one(users, {
    fields: [media.uploadedById],
    references: [users.id],
  }),
  apiKey: one(apiKeys, {
    fields: [media.apiKeyId],
    references: [apiKeys.id],
  }),
  likes: many(mediaLikes),
  comments: many(mediaComments),
  mentions: many(mediaMentions),
}));

export const mediaLikesRelations = relations(mediaLikes, ({ one }) => ({
  media: one(media, { fields: [mediaLikes.mediaId], references: [media.id] }),
  user: one(users, { fields: [mediaLikes.userId], references: [users.id] }),
}));

export const mediaCommentsRelations = relations(
  mediaComments,
  ({ one, many }) => ({
    media: one(media, {
      fields: [mediaComments.mediaId],
      references: [media.id],
    }),
    user: one(users, {
      fields: [mediaComments.userId],
      references: [users.id],
    }),
    parentComment: one(mediaComments, {
      fields: [mediaComments.parentCommentId],
      references: [mediaComments.id],
      relationName: "replies",
    }),
    replies: many(mediaComments, { relationName: "replies" }),
  }),
);

export const mediaMentionsRelations = relations(mediaMentions, ({ one }) => ({
  media: one(media, {
    fields: [mediaMentions.mediaId],
    references: [media.id],
  }),
  user: one(users, { fields: [mediaMentions.userId], references: [users.id] }),
}));

export const shareLinksRelations = relations(shareLinks, ({ one }) => ({
  media: one(media, { fields: [shareLinks.mediaId], references: [media.id] }),
  createdBy: one(users, {
    fields: [shareLinks.createdById],
    references: [users.id],
  }),
}));

export const reportsRelations = relations(reports, ({ one }) => ({
  media: one(media, { fields: [reports.mediaId], references: [media.id] }),
  reporter: one(users, {
    fields: [reports.reporterId],
    references: [users.id],
  }),
  resolvedBy: one(users, {
    fields: [reports.resolvedById],
    references: [users.id],
  }),
}));

export const blurRequestsRelations = relations(blurRequests, ({ one }) => ({
  media: one(media, {
    fields: [blurRequests.mediaId],
    references: [media.id],
  }),
  requester: one(users, {
    fields: [blurRequests.requesterId],
    references: [users.id],
  }),
}));

export const apiKeysRelations = relations(apiKeys, ({ one }) => ({
  user: one(users, { fields: [apiKeys.userId], references: [users.id] }),
}));

export const dataExportsRelations = relations(dataExports, ({ one }) => ({
  user: one(users, { fields: [dataExports.userId], references: [users.id] }),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  user: one(users, { fields: [auditLogs.userId], references: [users.id] }),
}));

export const faceScansRelations = relations(faceScans, ({ one }) => ({
  user: one(users, { fields: [faceScans.userId], references: [users.id] }),
}));

export const facePrivacyPreferencesRelations = relations(
  facePrivacyPreferences,
  ({ one }) => ({
    user: one(users, {
      fields: [facePrivacyPreferences.userId],
      references: [users.id],
    }),
  }),
);

export const eventFaceIndexesRelations = relations(
  eventFaceIndexes,
  ({ one }) => ({
    event: one(events, {
      fields: [eventFaceIndexes.eventId],
      references: [events.id],
    }),
  }),
);

export const mediaFaceDetectionsRelations = relations(
  mediaFaceDetections,
  ({ one }) => ({
    media: one(media, {
      fields: [mediaFaceDetections.mediaId],
      references: [media.id],
    }),
  }),
);

export const faceMatchSuggestionsRelations = relations(
  faceMatchSuggestions,
  ({ one }) => ({
    user: one(users, {
      fields: [faceMatchSuggestions.userId],
      references: [users.id],
    }),
    media: one(media, {
      fields: [faceMatchSuggestions.mediaId],
      references: [media.id],
    }),
  }),
);
