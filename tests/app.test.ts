import { beforeEach, expect, mock, test } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { db } from "@/server/db";
import * as schema from "@/server/db/schema";
import { addAlbum, addFolder, addPhoto, addUser, signIn } from "./world";

const jar = new Map<string, string>();
let sent = new Headers();
mock.module("next/headers", () => ({
  headers: async () => sent,
  cookies: async () => ({
    get: (name: string) =>
      jar.has(name) ? { value: jar.get(name) } : undefined,
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}));
mock.module("next/cache", () => ({ revalidatePath: () => {} }));
mock.module("@/server/background", () => ({ inBackground: () => {} }));

const { appQueries } = await import("@/features/app/api");
const { finishAppSignIn } = await import("@/features/app/sign-in");
const { challengeOf } = await import("@/server/auth/app-session");
const session = await import("@/app/api/app/v1/session/route");
const onboarding = await import("@/app/api/app/v1/onboarding/route");
const me = await import("@/app/api/app/v1/me/route");
const action = await import("@/app/api/app/v1/action/[name]/route");
const query = await import("@/app/api/app/v1/query/[name]/route");

const verifier = "v".repeat(43);
const challenge = challengeOf(verifier);

type Route<P> = (
  request: NextRequest,
  context: { params: Promise<P> },
) => Promise<Response>;

async function call<P>(
  route: Route<P>,
  options: {
    method?: string;
    body?: unknown;
    token?: string;
    params?: P;
    search?: string;
  } = {},
) {
  const { method = "GET", body, token, search = "" } = options;
  sent = new Headers(token ? { authorization: `Bearer ${token}` } : {});
  const request = new NextRequest(`http://localhost/app${search}`, {
    method,
    headers: sent,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const params = Promise.resolve(options.params ?? ({} as P));
  const response = await route(request, { params });
  return { status: response.status, body: await response.json() };
}

const codeIn = (link: string) => new URL(link).searchParams.get("code") ?? "";

async function signInPhone(user: typeof schema.users.$inferSelect) {
  const code = codeIn(
    await finishAppSignIn({ kind: "member", user }, challenge),
  );
  const { body } = await call(session.POST, {
    method: "POST",
    body: { code, verifier, device: "Test phone" },
  });
  return body.token as string;
}

beforeEach(() => jar.clear());

test("a code only works for the phone that asked for it", async () => {
  const user = await addUser();
  const code = codeIn(
    await finishAppSignIn({ kind: "member", user }, challenge),
  );
  const stolen = await call(session.POST, {
    method: "POST",
    body: { code, verifier: "x".repeat(43), device: "Thief" },
  });
  expect(stolen.status).toBe(401);
});

test("signing in, and out again", async () => {
  const user = await addUser();
  const token = await signInPhone(user);
  const signedIn = await call(me.GET, { token });
  expect(signedIn.body.viewer.id).toBe(user.id);

  await call(session.DELETE, { method: "DELETE", token });
  expect((await call(me.GET, { token })).body.viewer).toBeNull();
});

test("a phone that wasn't used for months has to sign in again", async () => {
  const user = await addUser();
  const token = await signInPhone(user);
  const lastUsedAt = new Date(Date.now() - 91 * 86_400_000);
  await db
    .update(schema.appSessions)
    .set({ lastUsedAt })
    .where(eq(schema.appSessions.userId, user.id));
  expect((await call(me.GET, { token })).body.viewer).toBeNull();
});

test("banned people get no code, and lose what they had", async () => {
  const user = await addUser();
  const token = await signInPhone(user);
  await db
    .update(schema.users)
    .set({ isBanned: true })
    .where(eq(schema.users.id, user.id));
  const { forgetViewer } = await import("@/server/auth/viewer");
  forgetViewer(user.id);
  const answer = await call(me.GET, { token });
  expect(answer.body).toMatchObject({ viewer: null, banned: true });
  const link = await finishAppSignIn(
    { kind: "member", user: { ...user, isBanned: true } },
    challenge,
  );
  expect(link).toContain("error=banned");
});

test("someone new picks a name and has an account", async () => {
  const hackclubId = crypto.randomUUID();
  const identity = {
    hackclubId,
    email: "new@example.com",
    slackId: "UNEW",
    verificationStatus: "verified",
    hcaAccessToken: "secret",
  };
  const code = codeIn(
    await finishAppSignIn({ kind: "new", identity }, challenge),
  );
  const first = await call(session.POST, {
    method: "POST",
    body: { code, verifier, device: "Test phone" },
  });
  expect(first.body.token).toBeUndefined();

  const handle = `new_${hackclubId.slice(0, 8)}`;
  const done = await call(onboarding.POST, {
    method: "POST",
    body: { onboarding: first.body.onboarding, handle, device: "Test phone" },
  });
  const { body } = await call(me.GET, { token: done.body.token });
  expect(body.viewer.handle).toBe(handle);
});

test("onboarding needs proof of who it is", async () => {
  const answer = await call(onboarding.POST, {
    method: "POST",
    body: { handle: "sneaky", device: "Test phone" },
  });
  expect(answer.status).toBe(401);
});

test("actions don't work with a cookie, and only the listed ones exist", async () => {
  const user = await addUser();
  const album = await addAlbum({ visibility: "public" });
  const photo = await addPhoto(album.id, user.id);
  const { createSession } = await import("@/server/auth/session");
  await createSession(user.id);
  const like = { method: "POST", body: { args: [photo.id, true] } };
  const withCookie = await call(action.POST, {
    ...like,
    params: { name: "setMediaLike" },
  });
  expect(withCookie.status).toBe(401);

  const token = await signInPhone(user);
  const withToken = await call(action.POST, {
    ...like,
    token,
    params: { name: "setMediaLike" },
  });
  expect(withToken).toEqual({ status: 200, body: { likeCount: 1 } });
  for (const name of ["approveBlur", "deleteEvent", "constructor"]) {
    const answer = await call(action.POST, {
      ...like,
      token,
      params: { name },
    });
    expect(answer.status).toBe(404);
  }
});

test("a phone can't read admin queries or albums it may not see", async () => {
  const admin = await addUser({ isGlobalAdmin: true });
  const token = await signInPhone(admin);
  const params = { name: "faceAdmin" };
  expect((await call(query.GET, { token, params })).status).toBe(404);

  const hidden = await addAlbum({ visibility: "unlisted" });
  const stranger = await signInPhone(await addUser());
  const answer = await call(query.GET, {
    token: stranger,
    params: { name: "album" },
    search: `?input=${encodeURIComponent(JSON.stringify(hidden.slug))}`,
  });
  expect(answer.status).toBe(404);
});

/**
 * Real answers, which the app's own tests read too. Every field in them has to
 * stay: phones that don't update still expect it. To add new ones, run this
 * with UPDATE_FIXTURES=1.
 */
const maya = await addUser({
  handle: "fixture_maya",
  preferredName: "Maya",
  slackId: "UMAYA",
  bio: "Hi!",
  socialLinks: { github: "maya" },
});
const omar = await addUser({ handle: "fixture_omar", preferredName: "Omar" });
const folder = await addFolder({
  name: "Fixtures",
  slug: "fixtures",
  description: "For tests",
  visibility: "public",
});
const album = await addAlbum({
  name: "Fixture album",
  slug: "fixture-album",
  description: "For tests",
  seriesId: folder.id,
  visibility: "public",
  eventDate: new Date("2026-06-20T00:00:00Z"),
  locationCity: "Vienna",
  locationCountry: "Austria",
  latitude: 48.2,
  longitude: 16.37,
});
const photo = await addPhoto(album.id, maya.id, {
  filename: "fixture.jpg",
  width: 4000,
  height: 3000,
  caption: "Hello",
  latitude: 48.2,
  longitude: 16.37,
  takenAt: new Date("2026-06-20T12:00:00Z"),
  exifData: {
    make: "Canon",
    model: "EOS R6",
    LensModel: "RF 35mm",
    fNumber: 1.8,
    exposureTime: 0.01,
    focalLength: 35,
    iso: 200,
    gpsLatitude: 48.2,
    gpsLongitude: 16.37,
  },
  metadata: { color: "#123456", blurDataURL: "data:image/webp;base64,AAAA" },
});
await db.insert(schema.eventParticipants).values([
  { eventId: album.id, userId: maya.id },
  { eventId: album.id, userId: omar.id },
]);
await db
  .insert(schema.mediaLikes)
  .values({ mediaId: photo.id, userId: maya.id });
await db
  .insert(schema.mediaMentions)
  .values({ mediaId: photo.id, userId: omar.id });
const [comment] = await db
  .insert(schema.mediaComments)
  .values({ mediaId: photo.id, userId: omar.id, content: "Nice!" })
  .returning();
await db.insert(schema.mediaComments).values({
  mediaId: photo.id,
  userId: maya.id,
  content: "Thanks",
  parentCommentId: comment.id,
});
await db
  .insert(schema.reports)
  .values({ mediaId: photo.id, reporterId: maya.id, reason: "Too nice" });
await db.insert(schema.blurRequests).values({
  mediaId: photo.id,
  requesterId: maya.id,
  regions: [],
  blurredS3Key: "x",
  status: "rejected",
});
const [scan] = await db
  .insert(schema.faceScans)
  .values({ userId: maya.id, status: "ready" })
  .returning();
await db
  .insert(schema.mediaFaceScans)
  .values({ mediaId: photo.id, sourceS3Key: "x" });
const [face] = await db
  .insert(schema.mediaFaceDetections)
  .values({
    mediaId: photo.id,
    faceIndex: 0,
    boxX: 0.4,
    boxY: 0.3,
    boxWidth: 0.1,
    boxHeight: 0.2,
    templateEncrypted: "x",
  })
  .returning();
await db.insert(schema.faceMatchSuggestions).values({
  detectionId: face.id,
  mediaId: photo.id,
  userId: maya.id,
  faceScanId: scan.id,
  similarity: 0.9,
});
await db
  .insert(schema.dataExports)
  .values({ userId: maya.id, status: "completed" });

const scope = { kind: "event", eventId: album.id };
const INPUTS: Record<string, unknown> = {
  library: { scope },
  libraryUpdates: { scope },
  photos: [photo.id],
  timeline: { scope, by: "taken" },
  uploadTargets: undefined,
  photoInfo: photo.id,
  likes: photo.id,
  search: "fixture",
  suggest: { kind: "person", text: "fixture" },
  people: "fixture",
  map: undefined,
  privacy: undefined,
  faceSuggestions: undefined,
  profileAlbums: maya.id,
  myReports: undefined,
  myBlurRequests: undefined,
  albums: undefined,
  album: album.slug,
  folder: folder.slug,
  albumPlace: album.id,
  profile: "fixture_maya",
  handleIsFree: { handle: "nobody_has_this" },
  dataExport: undefined,
  notifications: undefined,
};

const typeOf = (value: unknown) =>
  value === null ? "null" : Array.isArray(value) ? "array" : typeof value;

/** What an old answer had that this one doesn't. */
function missing(before: unknown, now: unknown, at: string): string[] {
  const [was, is] = [typeOf(before), typeOf(now)];
  if (was === "null" || is === "null") return [];
  if (was !== is) return [`${at} was ${was} and is ${is}`];
  if (Array.isArray(before) && Array.isArray(now)) {
    return before.length && now.length
      ? missing(before[0], now[0], `${at}[]`)
      : [];
  }
  if (was !== "object") return [];
  const fields = now as Record<string, unknown>;
  return Object.entries(before as object).flatMap(([key, value]) =>
    key in fields
      ? missing(value, fields[key], `${at}.${key}`)
      : [`${at}.${key} is gone`],
  );
}

for (const [name, { schema: input, run }] of Object.entries(appQueries)) {
  test(`the app still understands "${name}"`, async () => {
    expect(INPUTS).toContainKey(name);
    const parsed = input.parse(INPUTS[name]);
    const answer = JSON.parse(
      JSON.stringify(
        (await run(await signIn(maya.id), parsed as never)) ?? null,
      ),
    );
    const file = `tests/fixtures/app/${name}.json`;
    if (process.env.UPDATE_FIXTURES) {
      writeFileSync(file, `${JSON.stringify(answer, null, 2)}\n`);
    }
    expect(existsSync(file)).toBe(true);
    expect(
      missing(JSON.parse(readFileSync(file, "utf8")), answer, name),
    ).toEqual([]);
  });
}
