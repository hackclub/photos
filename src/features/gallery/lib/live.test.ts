import { expect, test } from "bun:test";
import type { MediaItem } from "@/lib/media-types";
import { mergeUpdates } from "./live";

const item = (id: string, seconds = Number(id), album = "album") =>
  ({
    id,
    uploadedAt: new Date(seconds * 1000).toISOString(),
    event: { id: album, name: album, slug: album },
  }) as MediaItem;
const items = (...ids: number[]) => ids.map((id) => item(`${id}`));
const page = (
  list: MediaItem[],
  nextCursor: string | null = "more",
  visibleEventIds = ["album"],
) => ({ items: list, nextCursor, visibleEventIds });
const ids = (list: MediaItem[]) => list.map(({ id }) => id).join("");

test("new photos come in on top, and older ones stay", () => {
  const changed = { ...item("3"), caption: "changed" };
  const merged = mergeUpdates(
    items(3, 2, 1, 1),
    page([item("4"), changed]),
    "desc",
  );
  expect(ids(merged)).toBe("4321");
  expect(merged[1].caption).toBe("changed");
});

test("only what should have been on the page is gone", () => {
  const next = page(items(6, 4, 2));
  expect(ids(mergeUpdates(items(5, 4, 3, 2, 1), next, "desc"))).toBe("6421");
});

test("works the other way around too", () => {
  const next = page(items(1, 3));
  expect(ids(mergeUpdates(items(1, 2, 3, 4, 5), next, "asc"))).toBe("1345");
});

test("photos from the same moment always have the same order", () => {
  const next = page([item("c", 1), item("b", 1)]);
  expect(ids(mergeUpdates([item("a", 1)], next, "desc"))).toBe("cba");
});

test("albums you can't see any more disappear", () => {
  const before = [item("3"), item("1", 1, "private"), item("0")];
  expect(ids(mergeUpdates(before, page(items(4, 3)), "desc"))).toBe("430");
});

test("no access means no photos", () => {
  expect(mergeUpdates(items(3, 1), page([], null, []), "desc")).toEqual([]);
});

test("starting over drops everything that was there", () => {
  const merged = mergeUpdates(items(3, 1), page(items(4)), "desc", true);
  expect(ids(merged)).toBe("4");
});

test("a page with nothing after it is all there is", () => {
  const merged = mergeUpdates(items(3, 1), page(items(2), null), "desc");
  expect(ids(merged)).toBe("2");
});
