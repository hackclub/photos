import { z } from "zod";

const day = z.iso.date();
const names = z.array(z.string().trim().min(1).max(200)).max(20);

const libraryFilters = z
  .object({
    text: z.string().max(500),
    type: z.enum(["photo", "video"]),
    /** Handles without the @, or ids. */
    uploaders: names,
    /** Who's in it. Handles without the @, or ids. */
    people: names,
    albums: names,
    folders: names,
    from: day,
    to: day,
    liked: z.boolean(),
    mine: z.boolean(),
    has: z.array(z.enum(["location", "comments", "caption", "likes"])),
    camera: z.string().trim().max(100),
    orientation: z.enum(["portrait", "landscape", "square"]),
  })
  .partial();

export type LibraryFilters = z.infer<typeof libraryFilters>;
export type HasFlag = NonNullable<LibraryFilters["has"]>[number];
export type Orientation = NonNullable<LibraryFilters["orientation"]>;

const sortKeys = ["taken", "uploaded", "likes"] as const;
export type SortKey = (typeof sortKeys)[number];

export const libraryScope = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("all") }),
  z.object({ kind: z.literal("event"), eventId: z.guid() }),
  z.object({ kind: z.literal("series"), seriesId: z.guid() }),
  z.object({
    kind: z.enum(["uploads", "likes", "mentions"]),
    userId: z.guid(),
  }),
]);
export type LibraryScope = z.infer<typeof libraryScope>;

export const libraryQuery = z.object({
  scope: libraryScope,
  filters: libraryFilters.optional(),
  sort: z.enum(sortKeys).default("taken"),
  order: z.enum(["asc", "desc"]).default("desc"),
  cursor: z.string().max(100).nullish(),
  limit: z.number().int().min(1).max(300).default(160),
});
export type LibraryQuery = z.infer<typeof libraryQuery>;
