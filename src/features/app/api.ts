import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { joinEvent, leaveEvent } from "@/features/albums/actions";
import {
  getAlbumPage,
  getAlbumsAndFolders,
  getFolderPage,
} from "@/features/albums/queries";
import { requestBlur, requestFaceBlur } from "@/features/blur/actions";
import { deleteAllFaceData, updatePrivacy } from "@/features/faces/actions";
import { faceQueries } from "@/features/faces/queries";
import {
  createReport,
  deleteMedia,
  savePoster,
  updateCaption,
} from "@/features/gallery/actions";
import { libraryQueries } from "@/features/gallery/queries";
import {
  addMention,
  createComment,
  createShareLink,
  deleteComment,
  removeMention,
  reviewFaceSuggestion,
  setCommentLike,
  setMediaLike,
} from "@/features/lightbox/actions";
import { photoQueries } from "@/features/lightbox/queries";
import { mapQueries } from "@/features/map/queries";
import { searchQueries } from "@/features/search/queries";
import {
  abortParts,
  completeParts,
  findDuplicates,
  signParts,
  startUpload,
} from "@/features/uploads/actions";
import { updateProfile } from "@/features/users/actions";
import { deleteUserContent } from "@/features/users/deletion";
import { getLatestExport } from "@/features/users/export";
import {
  deleteExport,
  requestDataExport,
} from "@/features/users/export-actions";
import { ensureHandleIsFree, handle } from "@/features/users/handle";
import { findProfile, userQueries } from "@/features/users/queries";
import { userAction } from "@/server/action";
import { auditLog } from "@/server/audit";
import { db } from "@/server/db";
import { events } from "@/server/db/schema";
import { ensure } from "@/server/errors";
import { defineQuery, defineUserQuery, found, nothing } from "@/server/query";
import { getPreferences, setPreference } from "@/server/slack/preferences";

/**
 * Everything the phone app can do. Apps that are already on phones call these
 * by name, so a name or a field in an answer can be added here, but never
 * changed or taken away. `tests/app.test.ts` watches over that.
 */
export const appQueries = {
  library: libraryQueries.library,
  libraryUpdates: libraryQueries.libraryUpdates,
  photos: libraryQueries.photos,
  timeline: libraryQueries.timeline,
  uploadTargets: libraryQueries.uploadTargets,
  photoInfo: photoQueries.photoInfo,
  likes: photoQueries.likes,
  search: searchQueries.search,
  suggest: searchQueries.suggest,
  people: searchQueries.people,
  map: mapQueries.map,
  privacy: faceQueries.privacy,
  faceSuggestions: faceQueries.faceSuggestions,
  profileAlbums: userQueries.profileAlbums,
  myReports: userQueries.myReports,
  myBlurRequests: userQueries.myBlurRequests,

  albums: defineQuery(nothing, (viewer) => getAlbumsAndFolders(viewer)),
  album: defineQuery(z.string().max(200), (viewer, slug) =>
    found(getAlbumPage(viewer, slug)),
  ),
  folder: defineQuery(z.string().max(200), (viewer, slug) =>
    found(getFolderPage(viewer, slug)),
  ),
  /** When and where it was, to find photos of it in someone's own library. */
  albumPlace: defineUserQuery(z.guid(), async (viewer, eventId) => {
    const event = await found(
      db.query.events
        .findFirst({
          where: eq(events.id, eventId),
          columns: { slug: true, latitude: true, longitude: true },
        })
        .then((row) => row ?? null),
    );
    await found(getAlbumPage(viewer, event.slug));
    return { latitude: event.latitude, longitude: event.longitude };
  }),
  profile: defineUserQuery(z.string().max(100), async (viewer, username) => {
    const result = await found(findProfile(viewer, username));
    if (result.profile) return result.profile;
    const moved = await found(findProfile(viewer, result.movedTo.id));
    return found(Promise.resolve(moved.profile ?? null));
  }),
  /** Fails with why not. Also for people who don't have an account yet. */
  handleIsFree: defineQuery(
    z.object({ handle, userId: z.guid().optional() }),
    async (_viewer, input) => {
      await ensureHandleIsFree(input.handle, input.userId);
      return {};
    },
  ),
  dataExport: defineUserQuery(nothing, (viewer) => getLatestExport(viewer.id)),
  notifications: defineUserQuery(nothing, (viewer) =>
    getPreferences(viewer.id),
  ),
};

const setNotification = userAction(
  "Failed to save that",
  [z.string().max(50), z.boolean()],
  (viewer, category, enabled) => setPreference(viewer.id, category, enabled),
);

/** The web's version also lets go of its cookies. */
const deleteAccount = userAction(
  "Failed to delete account",
  [],
  async (viewer) => {
    ensure(
      await deleteUserContent(viewer.id),
      "Some files could not be removed from storage, so your account is still there. Please try again.",
    );
    await auditLog(viewer.id, "delete", "user", viewer.id, {
      action: "self_delete",
    });
  },
);

export const appActions = {
  joinEvent,
  leaveEvent,
  setMediaLike,
  setCommentLike,
  createComment,
  deleteComment,
  addMention,
  removeMention,
  reviewFaceSuggestion,
  createShareLink,
  deleteMedia,
  updateCaption,
  createReport,
  savePoster,
  requestBlur,
  requestFaceBlur,
  updatePrivacy,
  deleteAllFaceData,
  updateProfile,
  deleteAccount,
  requestDataExport,
  deleteExport,
  setNotification,
  startUpload,
  signParts,
  completeParts,
  abortParts,
  findDuplicates,
};
