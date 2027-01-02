import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";
import { ensure } from "@/server/errors";

export const handle = z
  .string()
  .regex(/^\w*$/, "Handle can only contain letters, numbers, and underscores")
  .min(3, "Handle must be between 3 and 20 characters")
  .max(20, "Handle must be between 3 and 20 characters");

export async function ensureHandleIsFree(wanted: string, userId?: string) {
  const owner = await db.query.users.findFirst({
    where: and(
      eq(users.handle, wanted),
      userId ? ne(users.id, userId) : undefined,
    ),
    columns: { id: true },
  });
  ensure(!owner, "Handle is already taken");
}
