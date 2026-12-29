import "server-only";

// Face search progress is polled directly from Postgres by the WebSocket route,
// so no external Redis pub/sub broker is needed. These helpers stay as no-ops
// for callers that notify on progress/completion.
export async function publishFaceSearchProgress(
  _eventId: string,
  _progress: { indexed: number; total: number },
) {}

export async function publishFaceSearchDone(_eventId: string) {}
