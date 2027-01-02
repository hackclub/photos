import { expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { mergeAccounts, mergeInput } from "@/features/admin/merge";
import { db } from "@/server/db";
import {
  eventParticipants,
  media,
  mediaLikes,
  users,
} from "@/server/db/schema";
import { addAlbum, addPhoto, addUser } from "./world";

test("moves what was picked, and doesn't double what both had", async () => {
  const [source, target] = [await addUser({ bio: "old" }), await addUser()];
  const [moved, kept] = [await addAlbum(), await addAlbum()];
  const photo = await addPhoto(moved.id, source.id);
  await addPhoto(kept.id, source.id);
  for (const userId of [source.id, target.id]) {
    await db.insert(mediaLikes).values({ mediaId: photo.id, userId });
    await db.insert(eventParticipants).values({ eventId: moved.id, userId });
  }

  await mergeAccounts(
    mergeInput.parse({
      sourceId: source.id,
      targetId: target.id,
      uploadsIn: [moved.id],
      attendanceIn: [moved.id],
      move: ["likes"],
      profile: ["bio"],
      login: "alias",
    }),
  );

  const owners = await db
    .select({ album: media.eventId, owner: media.uploadedById })
    .from(media)
    .orderBy(media.uploadedAt);
  expect(owners).toContainEqual({ album: moved.id, owner: target.id });
  expect(owners).toContainEqual({ album: kept.id, owner: source.id });
  const likes = (userId: string) =>
    db.$count(mediaLikes, eq(mediaLikes.userId, userId));
  expect(await likes(target.id)).toBe(1);
  const [after] = await db.select().from(users).where(eq(users.id, target.id));
  expect(after.bio).toBe("old");
});

test("nobody can be merged into themselves", () => {
  const id = crypto.randomUUID();
  const input = { sourceId: id, targetId: id, login: "keep" };
  expect(mergeInput.safeParse(input).success).toBe(false);
});
