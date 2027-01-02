import { and, eq, isNotNull, isNull, lt, notExists, or } from "drizzle-orm";
import { getSession } from "@/server/auth/session";
import { db } from "@/server/db";
import { facePrivacyPreferences, faceScans, users } from "@/server/db/schema";
import { logger } from "@/server/logger";
import { getVisionQueue } from "@/server/faces/vision-client";

/** New people were just asked, in onboarding. */
const SETTLED = 3 * 24 * 60 * 60 * 1000;

/** There's one shot at this, so don't spend it while scans can't work. */
async function scansWork() {
  if (process.env.NODE_ENV !== "production") return true;
  try {
    await Promise.race([
      getVisionQueue(),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("Too slow")), 4000),
      ),
    ]);
    return true;
  } catch (error) {
    logger.warn("Face reminder skipped, the face service is down", error);
    return false;
  }
}

/**
 * Asks to remind this person that they can scan their face. Says yes once in
 * their life, and never to someone who has scanned before: they know about it,
 * and deleting a scan is an answer too. `done` means don't ask again.
 */
export async function POST() {
  const headers = { "Cache-Control": "private, no-store" };
  const session = await getSession();
  if (!session?.id)
    return Response.json({ show: false }, { status: 401, headers });

  const mine = eq(users.id, session.id);
  const askable = and(
    mine,
    isNull(users.faceNudgedAt),
    eq(users.isBanned, false),
    isNull(users.deletedAt),
    isNotNull(users.handle),
    notExists(
      db
        .select({ id: faceScans.id })
        .from(faceScans)
        .where(eq(faceScans.userId, session.id)),
    ),
    notExists(
      db
        .select({ id: facePrivacyPreferences.userId })
        .from(facePrivacyPreferences)
        .where(
          and(
            eq(facePrivacyPreferences.userId, session.id),
            or(
              isNotNull(facePrivacyPreferences.consentedAt),
              isNotNull(facePrivacyPreferences.revokedAt),
            ),
          ),
        ),
    ),
  );
  const [person] = await db
    .select({ createdAt: users.createdAt })
    .from(users)
    .where(askable);
  if (!person) return Response.json({ show: false, done: true }, { headers });
  const before = new Date(Date.now() - SETTLED);
  if (person.createdAt > before || !(await scansWork()))
    return Response.json({ show: false }, { headers });

  // Two tabs can ask at the same time; only one gets it.
  const claimed = await db
    .update(users)
    .set({ faceNudgedAt: new Date() })
    .where(and(askable, lt(users.createdAt, before)))
    .returning({ id: users.id });
  return Response.json({ show: claimed.length > 0, done: true }, { headers });
}
