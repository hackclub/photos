import {
  and,
  eq,
  isNotNull,
  isNull,
  lt,
  notExists,
  or,
  sql,
} from "drizzle-orm";
import { db } from "@/server/db";
import { facePrivacyPreferences, faceScans, users } from "@/server/db/schema";
import { vision } from "@/server/faces/vision-client";
import { noStore, userRoute } from "@/server/http";

/** New people were just asked, in onboarding. */
const SETTLED_MS = 3 * 24 * 60 * 60 * 1000;

/** There's one shot at this, so don't spend it while scans can't work. */
const scansWork = () =>
  process.env.NODE_ENV !== "production"
    ? true
    : Promise.race([
        vision.queue().then(
          () => true,
          () => false,
        ),
        new Promise<boolean>((done) => setTimeout(done, 4000, false)),
      ]);

/**
 * Asks to remind this person that they can scan their face. Says yes once in
 * their life, and never to someone who has scanned before: they know about it,
 * and deleting a scan is an answer too. `done` means don't ask again.
 */
export const POST = userRoute("Face reminder", async ({ viewer }) => {
  const answer = (show: boolean, done: boolean) =>
    Response.json({ show, done }, { headers: noStore });
  const one = { one: sql`1` };
  const askable = and(
    eq(users.id, viewer.id),
    isNull(users.faceNudgedAt),
    isNotNull(users.handle),
    notExists(
      db.select(one).from(faceScans).where(eq(faceScans.userId, viewer.id)),
    ),
    notExists(
      db
        .select(one)
        .from(facePrivacyPreferences)
        .where(
          and(
            eq(facePrivacyPreferences.userId, viewer.id),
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
  if (!person) return answer(false, true);

  const before = new Date(Date.now() - SETTLED_MS);
  if (person.createdAt > before || !(await scansWork())) {
    return answer(false, false);
  }
  // Two tabs can ask at the same time; only one gets it.
  const claimed = await db
    .update(users)
    .set({ faceNudgedAt: new Date() })
    .where(and(askable, lt(users.createdAt, before)))
    .returning({ id: users.id });
  return answer(claimed.length > 0, true);
});
