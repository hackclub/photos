import { eq, sum } from "drizzle-orm";
import { db } from "@/server/db";
import { media, users } from "@/server/db/schema";

const UNLIMITED = -1;

/** How many bytes this person may still upload. */
export async function remainingStorage(userId: string) {
  const user = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: { storageLimit: true, isGlobalAdmin: true, isBanned: true },
  });
  if (!user || user.isBanned) return 0;
  if (user.isGlobalAdmin || user.storageLimit === UNLIMITED) {
    return Number.POSITIVE_INFINITY;
  }
  const [usage] = await db
    .select({ bytes: sum(media.fileSize).mapWith(Number) })
    .from(media)
    .where(eq(media.uploadedById, userId));
  return user.storageLimit - (usage.bytes ?? 0);
}
