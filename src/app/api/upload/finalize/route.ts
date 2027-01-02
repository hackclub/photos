import { type NextRequest, NextResponse } from "next/server";
import { finalizeUpload } from "@/features/uploads/actions";
import { collectMediaTiming } from "@/server/media/timing";

// Finalizing decodes the original and builds its thumbnails. As a Server
// Action it would run strictly one at a time per browser (Next dispatches them
// serially), so a large upload queued behind itself. A route handler lets the
// browser's own concurrency limit decide how many run in parallel.
export const maxDuration = 300;

export async function POST(request: NextRequest) {
  // Same-origin only: cookie-authenticated, state-changing.
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) {
    return NextResponse.json(
      { success: false, error: "Forbidden" },
      { status: 403 },
    );
  }
  let body: { mediaId?: unknown; eventId?: unknown; data?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, error: "Invalid request" },
      { status: 400 },
    );
  }
  if (
    typeof body.mediaId !== "string" ||
    typeof body.eventId !== "string" ||
    typeof body.data !== "object" ||
    body.data === null
  ) {
    return NextResponse.json(
      { success: false, error: "Invalid request" },
      { status: 400 },
    );
  }
  const { mediaId, eventId, data } = body;
  const finalize = () =>
    finalizeUpload(
      mediaId,
      eventId,
      data as Parameters<typeof finalizeUpload>[2],
      true,
    );
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (request.headers.get("X-Photos-Timing") === "1") {
    const { result, header } = await collectMediaTiming(finalize);
    if (result.success) headers.set("Server-Timing", header);
    return NextResponse.json(result, { headers });
  }
  return NextResponse.json(await finalize(), { headers });
}
