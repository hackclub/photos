import { after } from "next/server";
import { logger } from "@/server/logger";

/** Runs after the response. A failure is logged and reaches nobody. */
export function inBackground(label: string, work: () => Promise<unknown>) {
  after(() => work().catch((error) => logger.error(`${label} failed`, error)));
}
