import type { LibraryUpdates } from "@/features/gallery/queries";
import type { MediaItem } from "@/lib/media-types";

/** The same order as the database's, for photos uploaded in the same moment too. */
const compare = (a: MediaItem, b: MediaItem) =>
  Date.parse(a.uploadedAt) - Date.parse(b.uploadedAt) ||
  (a.id < b.id ? -1 : Number(a.id > b.id));

/**
 * Brings what's on screen up to date with the first page as it is now. That
 * page only says something about photos up to its last one: older ones that
 * aren't on it are just further down.
 */
export function mergeUpdates(
  current: readonly MediaItem[],
  page: Pick<LibraryUpdates, "items" | "nextCursor" | "visibleEventIds">,
  order: "asc" | "desc",
  startOver = false,
) {
  const visible = new Set(page.visibleEventIds);
  const incoming = new Map(page.items.map((item) => [item.id, item]));
  const direction = order === "asc" ? 1 : -1;
  const last = page.nextCursor ? page.items.at(-1) : undefined;
  const kept = new Map(
    (startOver || !last ? [] : current)
      .filter(
        (item) =>
          visible.has(item.event.id) && compare(item, last!) * direction > 0,
      )
      .map((item) => [item.id, item]),
  );
  return [...new Map([...kept, ...incoming]).values()].sort(
    (a, b) => compare(a, b) * direction,
  );
}
