import { z } from "zod";
import { readAppToken, savePushToken } from "@/server/auth/app-session";
import { ensure } from "@/server/errors";
import { userRoute } from "@/server/http";

const body = z
  .object({
    token: z.string().regex(/^[0-9a-f]{32,200}$/i),
    sandbox: z.boolean().default(false),
  })
  .nullable();

/** Where to send this phone's notifications, or null to stop. */
export const PUT = userRoute("Saving a push token", async ({ request }) => {
  const token = readAppToken(request.headers);
  const parsed = body.safeParse(await request.json().catch(() => undefined));
  ensure(token && parsed.success, "Invalid request");
  await savePushToken(token, parsed.data);
  return { ok: true };
});
