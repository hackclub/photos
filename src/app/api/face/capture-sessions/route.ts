import { z } from "zod";
import { visibleEvent } from "@/features/albums/access";
import { ensure } from "@/server/errors";
import { createCaptureSession } from "@/server/faces/capture-sessions";
import { userRoute } from "@/server/http";
import { enforceRateLimit } from "@/server/rate-limit";

const body = z.strictObject({
  eventId: z.guid().optional(),
  mode: z.enum(["filter", "blur"]),
  autoSuggestions: z.boolean().default(true),
});

/** A link that lets a phone scan this person's face for them. */
export const POST = userRoute("Creating a phone link", async (input) => {
  const { request, viewer } = input;
  const parsed = body.safeParse(await request.json().catch(() => null));
  ensure(parsed.success, "Invalid capture request");
  const { eventId } = parsed.data;
  const event = eventId ? await visibleEvent(viewer, eventId) : null;
  await enforceRateLimit(`face_capture_session:${viewer.id}`, {
    limit: 20,
    window: 3600,
    message: "Too many phone capture links",
  });
  const { token, expiresAt } = await createCaptureSession({
    ...parsed.data,
    userId: viewer.id,
    eventName: event?.name,
  });
  const origin = process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin;
  return {
    token,
    url: new URL(`/face-capture/${token}`, origin).toString(),
    expiresAt: expiresAt.getTime(),
  };
});
