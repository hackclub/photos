import { and, desc, eq } from "drizzle-orm";
import { visibleEvent } from "@/features/albums/access";
import { getViewer, getViewerById } from "@/server/auth/viewer";
import { db } from "@/server/db";
import { facePrivacyPreferences, faceScans } from "@/server/db/schema";
import { AppError, ensure } from "@/server/errors";
import {
  claimCaptureSession,
  finishCaptureSession,
} from "@/server/faces/capture-sessions";
import { enrollFace } from "@/server/faces/enroll";
import { publicRoute, userRoute } from "@/server/http";
import { logger } from "@/server/logger";
import { enforceRateLimit } from "@/server/rate-limit";

const MB = 1024 * 1024;
const MAX_FRAME_BYTES = 15 * MB;
const MAX_CAPTURE_BYTES = 60 * MB;

export const GET = userRoute("Listing face scans", async ({ viewer }) => {
  const [scans, preferences] = await Promise.all([
    db.query.faceScans.findMany({
      where: and(
        eq(faceScans.userId, viewer.id),
        eq(faceScans.status, "ready"),
      ),
      columns: {
        id: true,
        isActive: true,
        highQuality: true,
        createdAt: true,
      },
      orderBy: [desc(faceScans.createdAt)],
      limit: 20,
    }),
    db.query.facePrivacyPreferences.findFirst({
      where: eq(facePrivacyPreferences.userId, viewer.id),
      columns: { autoSuggestionsEnabled: true },
    }),
  ]);
  return {
    scans,
    autoSuggestionsEnabled: preferences?.autoSuggestionsEnabled ?? true,
  };
});

async function readFrames(form: FormData) {
  const files = form
    .getAll("frames")
    .filter((value): value is File => value instanceof File);
  ensure(
    files.length >= 2 && files.length <= 10,
    "Capture between 2 and 10 camera frames",
  );
  for (const { type, size } of files) {
    ensure(
      type.startsWith("image/") && size <= MAX_FRAME_BYTES,
      "Invalid camera frame",
    );
  }
  const total = files.reduce((sum, file) => sum + file.size, 0);
  ensure(total <= MAX_CAPTURE_BYTES, "Camera capture is too large", 413);
  return Promise.all(
    files.map(async (file) => Buffer.from(await file.arrayBuffer())),
  );
}

/** From this browser, or from a phone that was handed a link by one. */
export const POST = publicRoute("Scanning a face", async ({ request }) => {
  const length = Number(request.headers.get("content-length"));
  ensure(
    length <= MAX_CAPTURE_BYTES + 2 * MB,
    "Camera capture is too large",
    413,
  );
  const token = request.headers.get("x-face-capture-token");
  const session = token ? await claimCaptureSession(token) : null;
  ensure(
    !token || session,
    "This phone capture link expired or is already in use",
    409,
  );
  try {
    const user = session
      ? await getViewerById(session.userId)
      : await getViewer();
    ensure(user && !user.isBanned, "Unauthorized", 401);
    await enforceRateLimit(`face_scan:${user.id}`, {
      limit: 10,
      window: 3600,
      message: "Too many face capture attempts",
    });
    const form = await request.formData();
    const eventId = session
      ? session.eventId
      : (form.get("eventId") as string | null);
    if (eventId) await visibleEvent(user, eventId);
    const scan = await enrollFace({
      userId: user.id,
      eventId: eventId || undefined,
      frames: await readFrames(form),
      highQuality: session
        ? session.mode === "blur"
        : form.get("highQuality") === "true",
      autoSuggestions: session
        ? session.autoSuggestions
        : form.get("autoSuggestions") !== "false",
    });
    if (session) {
      await finishCaptureSession(session, { scanId: scan.id }).catch((error) =>
        logger.error("A finished phone scan couldn't be handed over", error),
      );
    }
    return Response.json({ scan }, { status: 201 });
  } catch (error) {
    if (session) {
      await finishCaptureSession(session, {
        error:
          error instanceof AppError ? error.message : "Face capture failed",
      }).catch(() => undefined);
    }
    throw error;
  }
});
