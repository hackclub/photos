import { cookies } from "next/headers";
import { asJiggle, JIGGLE_COOKIE } from "@/components/motion/jiggle";
import { ensure } from "@/server/errors";
import { publicRoute, readJson } from "@/server/http";

/** Remembers how much this device wants things to move. */
export const POST = publicRoute("Saving the jiggle", async ({ request }) => {
  const body = await readJson<{ jiggle: string }>(request);
  const jiggle = asJiggle(body.jiggle);
  ensure(jiggle, "Not a jiggle");
  (await cookies()).set(JIGGLE_COOKIE, jiggle, {
    path: "/",
    maxAge: 365 * 24 * 60 * 60,
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
  return { jiggle };
});
