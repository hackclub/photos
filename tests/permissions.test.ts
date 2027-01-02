import { expect, test } from "bun:test";
import { and, eq, inArray } from "drizzle-orm";
import {
  canManageEvent,
  canUploadToEvent,
  canViewEvent,
  eventManagedBy,
  eventVisibleTo,
} from "@/server/auth/permissions";
import { db } from "@/server/db";
import {
  eventAdmins,
  eventParticipants,
  events,
  seriesAdmins,
  visibilityEnum,
} from "@/server/db/schema";
import { addAlbum, addFolder, addUser, signIn } from "./world";

const folder = await addFolder();
const albums = await Promise.all(
  visibilityEnum.enumValues.map((visibility) =>
    addAlbum({ visibility, seriesId: folder.id }),
  ),
);
const ids = albums.map((album) => album.id);

const person = async (
  values: Parameters<typeof addUser>[0],
  join?: (userId: string) => Promise<unknown>,
) => {
  const { id } = await addUser(values);
  await join?.(id);
  return signIn(id);
};
const people = {
  nobody: null,
  stranger: await person({}),
  participant: await person({}, (userId) =>
    db
      .insert(eventParticipants)
      .values(ids.map((eventId) => ({ eventId, userId }))),
  ),
  albumAdmin: await person({}, (userId) =>
    db.insert(eventAdmins).values(ids.map((eventId) => ({ eventId, userId }))),
  ),
  folderAdmin: await person({}, (userId) =>
    db.insert(seriesAdmins).values({ seriesId: folder.id, userId }),
  ),
  admin: await person({ isGlobalAdmin: true }),
  bannedAdmin: await person({ isGlobalAdmin: true, isBanned: true }),
};

const sees = {
  nobody: ["public"],
  stranger: ["public", "auth_required"],
  participant: ["public", "auth_required", "unlisted"],
  albumAdmin: ["public", "auth_required", "unlisted"],
  folderAdmin: ["public", "auth_required", "unlisted"],
  admin: ["public", "auth_required", "unlisted"],
  bannedAdmin: [],
};
const runsThem = ["albumAdmin", "folderAdmin", "admin"];
const mayUpload = [...runsThem, "participant"];

for (const [name, viewer] of Object.entries(people)) {
  const key = name as keyof typeof people;
  const wanted = albums
    .filter(({ visibility }) => (sees[key] as string[]).includes(visibility))
    .map((album) => album.id)
    .sort();

  test(`${name}: lists show exactly what can be opened`, async () => {
    const opened = await Promise.all(
      albums.map(
        async (album) => (await canViewEvent(viewer, album)) && album.id,
      ),
    );
    const listed = await db
      .select({ id: events.id })
      .from(events)
      .where(and(inArray(events.id, ids), eventVisibleTo(viewer)));
    expect(opened.filter((id) => id !== false).sort()).toEqual(wanted);
    expect(listed.map((row) => row.id).sort()).toEqual(wanted);
  });

  test(`${name}: managing and uploading`, async () => {
    const [album] = albums;
    expect(canManageEvent(viewer, album)).toBe(runsThem.includes(name));
    expect(await canUploadToEvent(viewer, album)).toBe(
      mayUpload.includes(name),
    );
    if (!viewer) return;
    const managed = await db
      .select({ id: events.id })
      .from(events)
      .where(and(eq(events.id, album.id), eventManagedBy(viewer)));
    expect(managed.length === 1).toBe(runsThem.includes(name));
  });
}
