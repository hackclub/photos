import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, lt } from "drizzle-orm";
import { inBackground } from "@/server/background";
import { db } from "@/server/db";
import { appSessions } from "@/server/db/schema";

const PREFIX = "hcp_app_";
const HOUR_MS = 60 * 60 * 1000;
/** A phone that hasn't opened the app for this long has to sign in again. */
const UNUSED_MS = 90 * 24 * HOUR_MS;

export const APP_SCHEME = "hackclubphotos";

const hash = (token: string) =>
  createHash("sha256").update(token).digest("hex");

/** What a phone sends first, so that only it can use the code it gets back. */
export const challengeOf = (verifier: string) =>
  createHash("sha256").update(verifier).digest("base64url");

export function readAppToken(headers: Pick<Headers, "get">) {
  const token = /^Bearer (\S+)$/.exec(headers.get("authorization") ?? "")?.[1];
  return token?.startsWith(PREFIX) ? token : null;
}

export async function createAppSession(userId: string, device: string) {
  const token = PREFIX + randomBytes(32).toString("base64url");
  await db.insert(appSessions).values({ userId, device, token: hash(token) });
  return token;
}

export async function appSessionUserId(token: string) {
  const now = Date.now();
  const session = await db.query.appSessions.findFirst({
    where: and(
      eq(appSessions.token, hash(token)),
      gt(appSessions.lastUsedAt, new Date(now - UNUSED_MS)),
    ),
    columns: { id: true, userId: true, lastUsedAt: true },
  });
  if (!session) return null;
  if (now - session.lastUsedAt.getTime() > HOUR_MS) {
    inBackground("Noting that the app was used", () =>
      db
        .update(appSessions)
        .set({ lastUsedAt: new Date(now) })
        .where(eq(appSessions.id, session.id)),
    );
  }
  return session.userId;
}

export const deleteAppSession = (token: string) =>
  db.delete(appSessions).where(eq(appSessions.token, hash(token)));

export const pruneAppSessions = () =>
  db
    .delete(appSessions)
    .where(lt(appSessions.lastUsedAt, new Date(Date.now() - UNUSED_MS)));

/** A push token belongs to one phone, whoever is signed in on it now. */
export async function savePushToken(
  token: string,
  push: { token: string; sandbox: boolean } | null,
) {
  await db.transaction(async (tx) => {
    if (push) {
      await tx
        .update(appSessions)
        .set({ pushToken: null })
        .where(eq(appSessions.pushToken, push.token));
    }
    await tx
      .update(appSessions)
      .set({ pushToken: push?.token ?? null, pushSandbox: push?.sandbox })
      .where(eq(appSessions.token, hash(token)));
  });
}
