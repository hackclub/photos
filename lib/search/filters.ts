/**
 * One filter model for every photo view: the Photos timeline, albums,
 * profiles, and search. Search queries (`from:@maya after:2025-06-01`) parse
 * into the same shape the filter bar edits.
 */
export type HasFlag = "location" | "comments" | "caption" | "likes";
export type Orientation = "portrait" | "landscape" | "square";
export type SortKey = "taken" | "uploaded" | "likes";

export type LibraryFilters = {
  /** Free text: caption, filename, album name, uploader. */
  text?: string;
  type?: "photo" | "video";
  /** Uploader handles (without @) or user ids. */
  uploaders?: string[];
  /** Album slugs, names or ids. */
  albums?: string[];
  /** Folder slugs, names or ids. */
  folders?: string[];
  /** People in the photo: handles or user ids. */
  people?: string[];
  /** Inclusive ISO dates (YYYY-MM-DD), compared to the capture date. */
  from?: string;
  to?: string;
  liked?: boolean;
  mine?: boolean;
  has?: HasFlag[];
  camera?: string;
  orientation?: Orientation;
};

export const SORT_LABELS: Record<SortKey, string> = {
  taken: "Date taken",
  uploaded: "Date uploaded",
  likes: "Most liked",
};

export function activeFilterCount(filters: LibraryFilters | undefined) {
  if (!filters) return 0;
  let count = 0;
  if (filters.text) count++;
  if (filters.type) count++;
  count += filters.uploaders?.length ?? 0;
  count += filters.albums?.length ?? 0;
  count += filters.folders?.length ?? 0;
  count += filters.people?.length ?? 0;
  if (filters.from || filters.to) count++;
  if (filters.liked) count++;
  if (filters.mine) count++;
  count += filters.has?.length ?? 0;
  if (filters.camera) count++;
  if (filters.orientation) count++;
  return count;
}
