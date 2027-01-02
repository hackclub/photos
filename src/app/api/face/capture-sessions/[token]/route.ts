import { eq } from "drizzle-orm";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";
import { ensure } from "@/server/errors";
import {
  findCaptureSession,
  markCaptureOpened,
  revokeCaptureSession,
} from "@/server/faces/capture-sessions";
import { publicRoute, userRoute } from "@/server/http";

type Params = { token: string };
const EXPIRED = "Capture link expired";

/** Both the computer and the phone ask this while the scan is going on. */
export const GET = publicRoute<Params>(
  "Checking a phone link",
  async ({ params, viewer }) => {
    const session = await findCaptureSession(params.token);
    ensure(session, EXPIRED, 404);
    const owner = await db.query.users.findFirst({
      where: eq(users.id, session.userId),
      columns: { handle: true },
    });
    return {
      status: session.status,
      handle: owner?.handle ?? null,
      eventName: session.eventName,
      mode: session.mode,
      expiresAt: session.expiresAt.getTime(),
      error: session.error,
      // The phone isn't signed in, and has no business with this.
      scanId: viewer?.id === session.userId ? session.scanId : undefined,
    };
  },
);

/** The phone opened the link. */
export const POST = publicRoute<Params>(
  "Opening a phone link",
  async ({ params }) => {
    ensure(await markCaptureOpened(params.token), EXPIRED, 404);
    return { ok: true };
  },
);

export const DELETE = userRoute<Params>(
  "Revoking a phone link",
  async ({ params, viewer }) => {
    const revoked = await revokeCaptureSession(params.token, viewer.id);
    ensure(revoked, "Capture link not found", 404);
    return { ok: true };
  },
);
