import type { FaceReading } from "./capture";

type Point = { x: number; y: number };
type WorkerTracker = {
  detect: (video: HTMLVideoElement) => Promise<FaceReading | null>;
  stop: () => void;
};

/** Skip optional ML on explicitly constrained devices/connections. */
export function shouldUseFaceGuide(device: {
  cores?: number;
  memory?: number;
  saveData?: boolean;
  connection?: string;
}) {
  return !(
    (device.cores !== undefined && device.cores <= 2) ||
    (device.memory !== undefined && device.memory <= 2) ||
    device.saveData ||
    ["slow-2g", "2g"].includes(device.connection ?? "")
  );
}

export function readLandmarks(landmarks: Point[][]): FaceReading {
  const points = landmarks[0] ?? [];
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const left = points[234];
  const right = points[454];
  const nose = points[1];
  const span = left && right ? right.x - left.x : 0;
  return {
    faces: landmarks.length,
    cx: points.length ? (minX + maxX) / 2 : 0,
    cy: points.length ? (minY + maxY) / 2 : 0,
    size: points.length ? maxX - minX : 0,
    cutOff:
      points.length > 0 &&
      (minX < 0.01 || maxX > 0.99 || minY < 0.01 || maxY > 0.99),
    yaw: span > 0.01 && nose ? (nose.x - left.x) / span : null,
    points,
  };
}

let loading: Promise<WorkerTracker | null> | null = null;
let disabled = false;

/** Never imports or initializes ML on the UI thread. No unbounded waits. */
export function loadFaceTracker(): Promise<WorkerTracker | null> {
  if (typeof navigator === "undefined" || disabled)
    return Promise.resolve(null);
  const device = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  if (
    typeof Worker === "undefined" ||
    typeof createImageBitmap === "undefined" ||
    !shouldUseFaceGuide({
      cores: device.hardwareConcurrency,
      memory: device.deviceMemory,
      saveData: device.connection?.saveData,
      connection: device.connection?.effectiveType,
    })
  )
    return Promise.resolve(null);
  if (loading) return loading;
  loading = new Promise((resolve) => {
    let worker: Worker;
    try {
      worker = new Worker("/mediapipe/face-tracker.worker.js?v=2");
    } catch {
      disabled = true;
      resolve(null);
      return;
    }
    let stopped = false;
    let pending: ((reading: FaceReading | null) => void) | null = null;
    let frameTimer: ReturnType<typeof setTimeout> | undefined;
    let slowFrames = 0;
    let sentAt = 0;
    const startupTimer = setTimeout(() => stop(true), 3500);
    function stop(failed = false) {
      if (stopped) return;
      stopped = true;
      disabled ||= failed;
      clearTimeout(startupTimer);
      clearTimeout(frameTimer);
      worker.terminate();
      pending?.(null);
      pending = null;
      loading = null;
      resolve(null);
    }
    const tracker: WorkerTracker = {
      stop,
      async detect(video) {
        if (stopped || pending || !video.videoWidth || !video.videoHeight)
          return null;
        // Same aspect ratio, fewer pixels for guidance; capture keeps full quality.
        const scale = Math.min(
          1,
          480 / Math.max(video.videoWidth, video.videoHeight),
        );
        const bitmap = await createImageBitmap(video, {
          resizeWidth: Math.max(1, Math.round(video.videoWidth * scale)),
          resizeHeight: Math.max(1, Math.round(video.videoHeight * scale)),
        }).catch(() => null);
        if (!bitmap) {
          stop(true);
          return null;
        }
        if (stopped) {
          bitmap.close();
          return null;
        }
        return new Promise((done) => {
          pending = done;
          sentAt = performance.now();
          frameTimer = setTimeout(() => stop(true), 600);
          try {
            worker.postMessage({ type: "frame", bitmap, timestamp: sentAt }, [
              bitmap,
            ]);
          } catch {
            bitmap.close();
            stop(true);
          }
        });
      },
    };
    worker.onmessage = ({ data }) => {
      if (stopped) return;
      if (data.type === "ready") {
        clearTimeout(startupTimer);
        resolve(tracker);
      } else if (data.type === "reading") {
        clearTimeout(frameTimer);
        const done = pending;
        pending = null;
        const elapsed = performance.now() - sentAt;
        // Never paint a mesh projected onto an old video frame.
        done?.(elapsed <= 180 ? readLandmarks(data.landmarks) : null);
        slowFrames = elapsed > 180 ? slowFrames + 1 : 0;
        if (slowFrames >= 3) stop(true);
      } else if (data.type === "failed") stop(true);
    };
    worker.onerror = () => stop(true);
    worker.postMessage({ type: "init" });
  });
  return loading;
}
