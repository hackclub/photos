import type { LibraryLivePage } from "@/app/actions/library";
import type { MediaItem } from "@/types/media";

/** Match the database's (uploadedAt, uuid) ordering, including equal timestamps. */
export function compareUploaded(a: MediaItem, b: MediaItem): number {
  const time =
    new Date(a.uploadedAt).getTime() - new Date(b.uploadedAt).getTime();
  return time || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/**
 * The first page is authoritative only through its last row, not over all loaded
 * history. In particular, a new upload displacing row 160 is NOT a deletion.
 */
export function mergeLibraryLivePage(
  current: MediaItem[],
  page: LibraryLivePage,
  order: "asc" | "desc",
  reset = false,
): MediaItem[] {
  const allowed = new Set(page.accessibleEventIds);
  const incoming = new Map(
    page.items
      .filter((item) => allowed.has(item.eventId ?? item.event?.id ?? ""))
      .map((item) => [item.id, item]),
  );
  const direction = order === "asc" ? 1 : -1;
  const boundary = page.items.at(-1);
  const retained = reset
    ? []
    : current.filter((item) => {
        const eventId = item.eventId ?? item.event?.id;
        // Fail closed for rows whose album can no longer be authorized.
        if (!eventId || !allowed.has(eventId)) return false;
        if (incoming.has(item.id)) return false;
        // An exhausted window covers the entire result, including empty results.
        if (!page.nextCursor || !boundary) return false;
        return compareUploaded(item, boundary) * direction > 0;
      });
  return [
    ...new Map(
      [...retained, ...incoming.values()].map((item) => [item.id, item]),
    ).values(),
  ].sort((a, b) => compareUploaded(a, b) * direction);
}
