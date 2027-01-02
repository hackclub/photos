import { liveChanges } from "@/features/app/live";
import { userRoute } from "@/server/http";

export const maxDuration = 300;
/** Ends a bit before the function would be cut off. The app comes right back. */
const OPEN_MS = 280_000;

export const GET = userRoute("Live changes", async ({ request, viewer }) => {
  return new Response(liveChanges(viewer, request.signal, OPEN_MS), {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
});
