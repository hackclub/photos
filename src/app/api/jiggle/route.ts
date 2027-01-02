import { cookies } from "next/headers";
import { asJiggle, JIGGLE_COOKIE } from "@/components/motion/jiggle";

/** Remembers how much this device wants things to move. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const jiggle = asJiggle(body?.jiggle);
  if (!jiggle) return Response.json({ error: "Not a jiggle" }, { status: 400 });
  (await cookies()).set(JIGGLE_COOKIE, jiggle, {
    path: "/",
    maxAge: 365 * 24 * 60 * 60,
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
  return new Response(null, { status: 204 });
}
