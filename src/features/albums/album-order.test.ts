import assert from "node:assert/strict";
import test from "node:test";
import { compareAlbums } from "./album-order";

type Album = Parameters<typeof compareAlbums>[0];

const album = (id: string, overrides: Partial<Album> = {}) => ({
  id,
  name: id,
  isMember: false,
  photoCount: 1,
  lastActivityAt: "2026-01-01",
  eventDate: "2025-01-01",
  ...overrides,
});
const order = (items: ReturnType<typeof album>[]) =>
  items.sort(compareAlbums).map((item) => item.id);

test("joined albums lead, recent uploads order each group, empty albums stay last", () => {
  assert.deepEqual(
    order([
      album("empty-joined", {
        isMember: true,
        photoCount: 0,
        lastActivityAt: null,
      }),
      album("active-other", { lastActivityAt: "2026-12-01" }),
      album("older-joined", { isMember: true }),
      album("recent-joined", { isMember: true, lastActivityAt: "2026-11-01" }),
      album("empty", { photoCount: 0, lastActivityAt: null }),
      album("older-other"),
    ]),
    [
      "recent-joined",
      "older-joined",
      "active-other",
      "older-other",
      "empty-joined",
      "empty",
    ],
  );
});

test("recent uploads outrank event dates and total photo counts", () => {
  assert.deepEqual(
    order([
      album("large-new-event", { photoCount: 1000, eventDate: "2027-01-01" }),
      album("new-upload-old-event", {
        lastActivityAt: "2026-02-01",
        eventDate: "2020-01-01",
      }),
    ]),
    ["new-upload-old-event", "large-new-event"],
  );
});

test("anonymous ordering and ties are deterministic, including missing dates", () => {
  const a = album("a", { lastActivityAt: null, eventDate: null });
  const b = album("b", { lastActivityAt: null, eventDate: null });
  assert.deepEqual(order([b, a]), ["a", "b"]);
  assert.equal(compareAlbums(a, a), 0);
});
