import { captureError } from "./capture";

export type Scan = { id: string; highQuality: boolean; createdAt: string };
export type FaceMatch = {
  detectionId: string;
  mediaId: string;
  similarity: number;
  region: { x: number; y: number; width: number; height: number };
};
export type Mode = "filter" | "blur";
export type Discovery = {
  count: number;
  eventCount: number;
  events: { name: string; slug: string; count: number }[];
  photos: { id: string; slug: string }[];
  ids?: string[];
};
export type PhoneStatus = {
  status: "created" | "opened" | "processing" | "completed" | "failed";
  eventName: string | null;
  /** Whose account the face is saved to. */
  handle: string | null;
  error?: string;
  scanId?: string;
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/face/${path}`, {
    cache: "no-store",
    ...init,
  });
  const body = await response.json().catch(() => null);
  if (response.ok && body) return body;
  throw new ApiError(captureError(body?.reason, body?.error), response.status);
}
const post = <T>(path: string, body?: object, signal?: AbortSignal) =>
  call<T>(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body ?? {}),
    signal,
  });

export const messageOf = (error: unknown) =>
  error instanceof Error && error.name !== "TimeoutError"
    ? error.message
    : "That took too long. Try again?";

export const listScans = () =>
  call<{ scans: Scan[]; autoSuggestionsEnabled: boolean }>("scans");
export const deleteScan = (id: string) =>
  call(`scans/${id}`, { method: "DELETE" });

/** Sends the pictures off. What comes back is a scan, and they're gone. */
export function saveScan(
  frames: Blob[],
  options: {
    eventId?: string;
    highQuality?: boolean;
    autoSuggestions?: boolean;
    /** From a phone that was handed a link. */
    token?: string;
  },
  signal: AbortSignal,
) {
  const form = new FormData();
  for (const [index, frame] of frames.entries()) {
    form.append("frames", frame, `capture-${index}.jpg`);
  }
  if (options.eventId) form.set("eventId", options.eventId);
  form.set("highQuality", String(options.highQuality ?? false));
  form.set("autoSuggestions", String(options.autoSuggestions ?? true));
  return call<{ scan?: Scan }>("scans", {
    method: "POST",
    body: form,
    headers: options.token ? { "x-face-capture-token": options.token } : {},
    signal: AbortSignal.any([signal, AbortSignal.timeout(45_000)]),
  });
}

export const searchAlbum = (
  input: { eventId: string; scanId: string; mode: Mode; poll: boolean },
  signal: AbortSignal,
) =>
  post<{
    scanId: string;
    matches: FaceMatch[];
    progress: { indexed: number; total: number };
  }>("search", input, signal);

export const discover = (scanId: string, full: boolean, signal?: AbortSignal) =>
  post<Discovery>("discover", { scanId, full }, signal);

export const createPhoneLink = (options: {
  eventId?: string;
  mode: Mode;
  autoSuggestions: boolean;
}) => post<{ token: string; url: string }>("capture-sessions", options);
export const checkPhoneLink = (token: string) =>
  call<PhoneStatus>(`capture-sessions/${token}`);
export const openPhoneLink = (token: string) =>
  post(`capture-sessions/${token}`);
export const dropPhoneLink = (token: string) =>
  void call(`capture-sessions/${token}`, {
    method: "DELETE",
    keepalive: true,
  }).catch(() => {});

export const mayNudge = () =>
  post<{ show: boolean; done: boolean }>("nudge").catch(() => null);
