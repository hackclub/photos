import { expect, test } from "bun:test";
import { getLibraryPage } from "@/features/gallery/queries";
import { addAlbum, addPhoto, addUser, signIn } from "./world";

const user = await addUser();
const album = await addAlbum({ visibility: "public" });
const scope = { kind: "event", eventId: album.id } as const;
const day = (n: number) => new Date(Date.UTC(2025, 0, n));

// Three of them were taken at the same moment, which is where pages break.
const photos: Awaited<ReturnType<typeof addPhoto>>[] = [];
for (const takenAt of [day(1), day(2), day(2), day(2), day(3), null]) {
  photos.push(
    await addPhoto(album.id, user.id, { takenAt, uploadedAt: day(4) }),
  );
}
await addPhoto(album.id, user.id, { blurStatus: "pending" });

async function readAll(order: "asc" | "desc", limit: number) {
  const ids: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await getLibraryPage(null, { scope, order, limit, cursor });
    ids.push(...page.items.map((item) => item.id));
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return ids;
}

test("pages have every photo once, in both directions", async () => {
  const newest = await readAll("desc", 2);
  expect(newest).toHaveLength(photos.length);
  expect(new Set(newest)).toEqual(new Set(photos.map((photo) => photo.id)));
  expect(newest[0]).toBe(photos[5].id);
  expect(newest.at(-1)).toBe(photos[0].id);
  expect(await readAll("asc", 2)).toEqual(newest.toReversed());
  expect(await readAll("desc", 50)).toEqual(newest);
});

test("photos that are under review are hidden from everybody", async () => {
  const admin = await addUser({ isGlobalAdmin: true });
  const { items } = await getLibraryPage(await signIn(admin.id), { scope });
  expect(items).toHaveLength(photos.length);
});

test("a private album has nothing for strangers", async () => {
  const secret = await addAlbum({ visibility: "unlisted" });
  await addPhoto(secret.id, user.id);
  const page = await getLibraryPage(await signIn(user.id), {
    scope: { kind: "event", eventId: secret.id },
  });
  expect(page.items).toEqual([]);
});
