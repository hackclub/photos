import { randomUUID } from "node:crypto";
import { getViewerById } from "@/server/auth/viewer";
import { db } from "@/server/db";
import * as schema from "@/server/db/schema";

type New<T extends { $inferInsert: object }> = Partial<T["$inferInsert"]>;

export async function addUser(values: New<typeof schema.users> = {}) {
  const key = randomUUID();
  const [user] = await db
    .insert(schema.users)
    .values({
      hackclubId: key,
      email: `${key}@example.com`,
      name: "Someone",
      handle: key.slice(0, 20),
      ...values,
    })
    .returning();
  return user;
}

export async function addFolder(values: New<typeof schema.series> = {}) {
  const [folder] = await db
    .insert(schema.series)
    .values({
      name: "Folder",
      slug: randomUUID(),
      createdById: values.createdById ?? (await addUser()).id,
      ...values,
    })
    .returning();
  return folder;
}

export async function addAlbum(values: New<typeof schema.events> = {}) {
  const [album] = await db
    .insert(schema.events)
    .values({
      name: "Album",
      slug: randomUUID(),
      createdById: values.createdById ?? (await addUser()).id,
      ...values,
    })
    .returning();
  return album;
}

export async function addPhoto(
  eventId: string,
  uploadedById: string,
  values: New<typeof schema.media> = {},
) {
  const [photo] = await db
    .insert(schema.media)
    .values({
      eventId,
      uploadedById,
      filename: "photo.jpg",
      mimeType: "image/jpeg",
      fileSize: 1,
      s3Key: `media/${randomUUID()}/original.jpg`,
      s3Url: "",
      ...values,
    })
    .returning();
  return photo;
}

/** Them, as they are in the database right now. */
export async function signIn(userId: string) {
  const viewer = await getViewerById(userId);
  if (!viewer) throw new Error("There's nobody with that id");
  return viewer;
}
