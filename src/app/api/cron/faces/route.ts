import {
  getFaceSystemSettings,
  queuePendingScans,
  syncFaceJobs,
} from "@/server/faces/indexing";
import { cronRoute } from "@/server/http";

export const maxDuration = 300;

export const GET = cronRoute("face-indexing", 280, async () => {
  const settings = await getFaceSystemSettings();
  if (settings.paused) return { paused: true };
  const deadline = Date.now() + 200_000;
  const synced = await syncFaceJobs(250, deadline);
  const queued = settings.scanNewUploads
    ? await queuePendingScans({ limit: 250, deadline })
    : null;
  return { synced, queued };
});
