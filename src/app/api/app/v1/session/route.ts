import { z } from "zod";
import { deviceName, redeemAppCode } from "@/features/app/sign-in";
import {
  createAppSession,
  deleteAppSession,
  readAppToken,
} from "@/server/auth/app-session";
import { ensure } from "@/server/errors";
import { noStore, publicRoute, userRoute } from "@/server/http";

const body = z.object({
  code: z.string().max(8000),
  verifier: z.string().min(43).max(128),
  device: deviceName,
});

/** Someone new gets `onboarding` instead of `token`, for `/onboarding`. */
export const POST = publicRoute("App sign-in", async ({ request }) => {
  const parsed = body.safeParse(await request.json().catch(() => null));
  ensure(parsed.success, "Invalid request");
  const { code, verifier, device } = parsed.data;
  const { userId, onboarding } = await redeemAppCode(code, verifier);
  return Response.json(
    userId ? { token: await createAppSession(userId, device) } : { onboarding },
    { headers: noStore },
  );
});

export const DELETE = userRoute("App sign-out", async ({ request }) => {
  const token = readAppToken(request.headers);
  if (token) await deleteAppSession(token);
  return { ok: true };
});
