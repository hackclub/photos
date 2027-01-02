import { eq } from "drizzle-orm";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";

/** The seeded admin, so nobody needs OAuth keys to run this. */
export const findDevAdmin = async () =>
  process.env.DEV_LOGIN === "true" && process.env.NODE_ENV !== "production"
    ? db.query.users.findFirst({
        where: eq(users.hackclubId, "dev-admin"),
        columns: { id: true },
      })
    : undefined;
