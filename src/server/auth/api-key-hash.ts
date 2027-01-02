import { createHash } from "node:crypto";

/** Keys are long and random, so a plain fast hash is enough. */
export const hashApiKey = (key: string) =>
  createHash("sha256").update(key).digest("hex");
