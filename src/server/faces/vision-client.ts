import "server-only";
import { AppError } from "@/server/errors";
import { logger } from "@/server/logger";

type VisionDetection = {
  /** The middle of the face, in pixels. */
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  confidence: number;
  image_width: number;
  image_height: number;
};

export type VisionFace = {
  template: string;
  detection: VisionDetection;
  quality: number;
};

export type VisionQueue = {
  paused: boolean;
  counts: Record<string, number>;
  jobs: {
    id?: string;
    type: string;
    state: string;
    progress: unknown;
    attemptsMade: number;
    failedReason: string | null;
    createdAt: string;
    processedAt: string | null;
    finishedAt: string | null;
  }[];
};

type Liveness =
  | {
      ok: true;
      template: string;
      face: VisionFace;
      spoof: number;
      spoofQuality: number;
    }
  | { ok: false; reason: string };

export class VisionRequestError extends AppError {
  constructor(
    readonly reason: string,
    readonly workerStatus: number,
  ) {
    super("Face search isn't working right now. Try again later.", 503);
  }
}

async function call<T>(method: string, path: string, body?: object) {
  const base = process.env.VISION_WORKER_URL ?? "http://127.0.0.1:3100";
  const token = process.env.VISION_WORKER_TOKEN || process.env.VISION_TOKEN;
  const response = await fetch(`${base}/v1${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body && JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(120_000),
  }).catch((error) => {
    logger.warn("Vision worker unreachable", error);
    throw new VisionRequestError("unreachable", 503);
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const reason = `${method} ${path}: ${data?.error ?? response.status}`;
    if (response.status !== 404) logger.warn(`Vision worker ${reason}`);
    throw new VisionRequestError(reason, response.status);
  }
  return data as T;
}

const gallery = (id: string) => `/galleries/${encodeURIComponent(id)}`;
const job = (id: string) => `/jobs/${encodeURIComponent(id)}`;

export const vision = {
  detectFaces: (jobId: string, payload: object) =>
    call<{ jobId: string }>("POST", "/jobs", {
      jobId,
      type: "detect-faces",
      payload,
    }),
  job: (id: string) =>
    call<{ status: string; result?: { faces?: VisionFace[] }; error?: string }>(
      "GET",
      job(id),
    ),
  cancelJob: (id: string) => call("DELETE", job(id)),
  checkLiveness: (frames: string[], highQuality: boolean) =>
    call<Liveness>("POST", "/liveness", { frames, highQuality }),
  compare: (a: string, b: string) =>
    call<{ similarity: number }>("POST", "/compare", { a, b }),
  createGallery: (name: string) =>
    call<{ galleryId: string }>("POST", "/galleries", { name }),
  deleteGallery: (id: string) => call("DELETE", gallery(id)),
  enroll: (
    id: string,
    template: string,
    metadata: { detectionId: string; mediaId: string },
  ) => call("POST", `${gallery(id)}/templates`, { template, metadata }),
  search: (id: string, template: string, minSimilarity: number) =>
    call<{
      candidates: {
        similarity: number;
        metadata: { detectionId?: string; mediaId?: string } | null;
      }[];
    }>("POST", `${gallery(id)}/search`, {
      probe: { template },
      maxResults: 5000,
      minSimilarity,
    }),
  queue: () => call<VisionQueue>("GET", "/admin/queue"),
  controlQueue: (action: "pause" | "resume" | "stop") =>
    call("POST", `/admin/queue/${action}`, {}),
};
