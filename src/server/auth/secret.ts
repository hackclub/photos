import { requireEnv } from "@/server/env";

/** Everything that's signed or encrypted for a browser comes from this. */
export const authSecret =
  process.env.NODE_ENV === "production"
    ? requireEnv("NEXTAUTH_SECRET")
    : process.env.NEXTAUTH_SECRET || "dev-insecure";
