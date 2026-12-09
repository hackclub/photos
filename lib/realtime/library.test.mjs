import assert from "node:assert/strict";
import test from "node:test";
import { mergeLibraryLivePage } from "./library.ts";

const item = (id, seconds = Number(id), eventId = "album") => ({
  id,
  eventId,
  uploadedAt: new Date(seconds * 1000),
  filename: `${id}.jpg`,
  mimeType: "image/jpeg",
  width: 10,
  height: 10,
  exifData: null,
  uploadedBy: { id: "viewer", name: "Viewer" },
});
const page = (items, nextCursor = "more", accessibleEventIds = ["album"]) => ({
  items,
  nextCursor,
  accessibleEventIds,
  viewerId: "viewer",
  permissionKey: "access",
});
const ids = (items) => items.map((row) => row.id);

test("descending additions update and deduplicate without deleting displaced history", () => {
  const updated = { ...item("3"), caption: "changed" };
  const result = mergeLibraryLivePage(
    [item("3"), item("2"), item("1"), item("1")],
    page([item("4"), updated]),
    "desc",
  );
  assert.deepEqual(ids(result), ["4", "3", "2", "1"]);
  assert.equal(result[1].caption, "changed");
});

test("only absent rows inside the first-window boundary are removed", () => {
  assert.deepEqual(
    ids(
      mergeLibraryLivePage(
        [item("5"), item("4"), item("3"), item("2"), item("1")],
        page([item("6"), item("4"), item("2")]),
        "desc",
      ),
    ),
    ["6", "4", "2", "1"],
  );
});

test("ascending merge uses the same bounded authority in the other direction", () => {
  assert.deepEqual(
    ids(
      mergeLibraryLivePage(
        [item("1"), item("2"), item("3"), item("4"), item("5")],
        page([item("1"), item("3")]),
        "asc",
      ),
    ),
    ["1", "3", "4", "5"],
  );
});

test("equal upload timestamps have deterministic id ordering", () => {
  assert.deepEqual(
    ids(
      mergeLibraryLivePage(
        [item("a", 1)],
        page([item("c", 1), item("b", 1)]),
        "desc",
      ),
    ),
    ["c", "b", "a"],
  );
});

test("permission loss prunes historical private albums outside the first window", () => {
  assert.deepEqual(
    ids(
      mergeLibraryLivePage(
        [item("3"), item("1", 1, "private"), item("0")],
        page([item("4"), item("3")]),
        "desc",
      ),
    ),
    ["4", "3", "0"],
  );
});

test("banned/empty authorization clears every cached row", () => {
  assert.deepEqual(
    mergeLibraryLivePage([item("3"), item("1")], page([], null, []), "desc"),
    [],
  );
});

test("permission revision reset drops even still-accessible historical rows", () => {
  assert.deepEqual(
    ids(
      mergeLibraryLivePage(
        [item("3"), item("1")],
        page([item("4")]),
        "desc",
        true,
      ),
    ),
    ["4"],
  );
});

test("exhausted window is authoritative for the entire filtered result", () => {
  assert.deepEqual(
    ids(
      mergeLibraryLivePage(
        [item("3"), item("1")],
        page([item("2")], null),
        "desc",
      ),
    ),
    ["2"],
  );
});
