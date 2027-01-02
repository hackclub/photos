import { z } from "zod";

export const albumKind = z.enum(["event", "series"]);
/** Albums are `event` and folders are `series`, in the database and the API. */
export type AlbumKind = z.infer<typeof albumKind>;

const optionalText = z
  .string()
  .trim()
  .max(5000)
  .nullish()
  .transform((text) => text || null);

export const visibility = z.enum(["public", "auth_required", "unlisted"]);
export type Visibility = z.infer<typeof visibility>;

const common = {
  name: z.string().trim().min(1, "It needs a name").max(200),
  slug: z.string().trim().min(1, "It needs a link").max(200),
  description: optionalText,
  visibility: visibility.default("auth_required"),
};

export const folderInput = z.object(common);
export type FolderInput = z.input<typeof folderInput>;

export const albumInput = z.object({
  ...common,
  requiresInvite: z.boolean().default(false),
  allowPublicSharing: z.boolean().optional(),
  eventDate: z.coerce.date().nullish(),
  location: optionalText,
  locationCity: optionalText,
  locationCountry: optionalText,
  latitude: z.number().min(-90).max(90).nullish(),
  longitude: z.number().min(-180).max(180).nullish(),
  seriesId: z.guid().nullish(),
});
export type AlbumInput = z.input<typeof albumInput>;

export const bulkAlbumInput = albumInput.omit({ seriesId: true }).extend({
  adminUserIds: z.array(z.guid()).max(50).default([]),
  pendingAdminSlackIds: z.array(z.string()).max(50).default([]),
});
export type BulkAlbumInput = z.input<typeof bulkAlbumInput>;
