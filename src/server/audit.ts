import { headers } from "next/headers";
import { db } from "@/server/db";
import { type auditActionEnum, auditLogs } from "@/server/db/schema";
import { logger } from "@/server/logger";

/** Good enough to see patterns, not to find out who someone is. */
const anonymize = (ip: string) =>
  ip.includes(":")
    ? `${ip.split(":").slice(0, 2).join(":")}:xxxx:xxxx:xxxx:xxxx:xxxx:xxxx`
    : ip.replace(/\.\d+\.\d+$/, ".xxx.xxx");

/** Gives back the entry's id, or null if it couldn't be saved. */
export async function auditLog(
  userId: string,
  action: (typeof auditActionEnum.enumValues)[number],
  resourceType: string,
  resourceId: string | null,
  details?: Record<string, unknown>,
): Promise<string | null> {
  try {
    const from = await headers();
    const ips = from.get("x-forwarded-for")?.split(",") ?? ["unknown"];
    const [entry] = await db
      .insert(auditLogs)
      .values({
        userId,
        action,
        resourceType,
        resourceId,
        details,
        ipAddress: ips.map((ip) => anonymize(ip.trim())).join(", "),
        userAgent: from.get("user-agent") ?? "unknown",
      })
      .returning({ id: auditLogs.id });
    return entry.id;
  } catch (error) {
    logger.error("Failed to create audit log", error);
    return null;
  }
}
