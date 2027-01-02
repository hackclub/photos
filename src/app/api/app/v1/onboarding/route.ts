import { z } from "zod";
import { deviceName } from "@/features/app/sign-in";
import { handle } from "@/features/users/handle";
import { finishOnboarding } from "@/features/users/onboarding";
import { createAppSession, readAppToken } from "@/server/auth/app-session";
import { readOnboardingToken } from "@/server/auth/session";
import { ensure, fail } from "@/server/errors";
import { noStore, publicRoute } from "@/server/http";

const body = z.object({
  /** Missing for someone who has an account, but no name yet. */
  onboarding: z.string().max(8000).nullish(),
  handle,
  device: deviceName,
});

export const POST = publicRoute("App onboarding", async (input) => {
  const { request, viewer } = input;
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const { onboarding, handle: wanted, device } = parsed.data;
  const current = readAppToken(request.headers);
  ensure(current || onboarding, "Unauthorized", 401);
  const fresh = onboarding ? await readOnboardingToken(onboarding) : null;
  const user = await finishOnboarding(current ? viewer : null, fresh, wanted);
  return Response.json(
    { token: current ?? (await createAppSession(user.id, device)) },
    { headers: noStore },
  );
});
