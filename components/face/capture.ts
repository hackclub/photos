export const FRAME_COUNT = 6;
const FRAME_GAP_MS = 350;

export function captureFrame(video: HTMLVideoElement | null): Promise<Blob> {
  if (!video?.videoWidth || !video.videoHeight) {
    return Promise.reject(new Error("Camera is not ready"));
  }
  const canvas = document.createElement("canvas");
  const scale = Math.min(
    1,
    720 / Math.max(video.videoWidth, video.videoHeight),
  );
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  const context = canvas.getContext("2d");
  if (!context)
    return Promise.reject(
      new Error("Your browser could not capture a frame. Try another browser."),
    );
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Capture failed"))),
      "image/jpeg",
      0.78,
    ),
  );
}

/** Grabs a short burst of frames; `onProgress` receives 0..1. */
export async function captureFrames(
  video: HTMLVideoElement | null,
  onProgress?: (fraction: number) => void,
) {
  const frames: Blob[] = [];
  for (let index = 0; index < FRAME_COUNT; index++) {
    frames.push(await captureFrame(video));
    onProgress?.((index + 1) / FRAME_COUNT);
    if (index < FRAME_COUNT - 1) {
      await new Promise((resolve) => setTimeout(resolve, FRAME_GAP_MS));
    }
  }
  return frames;
}

export function cameraErrorMessage(error: unknown) {
  return error instanceof DOMException && error.name === "NotAllowedError"
    ? "Camera access is blocked. Allow it in your browser settings, then try again."
    : "The camera could not start.";
}

export function captureError(reason?: string, fallback?: string) {
  if (reason === "SPOOF") {
    return "That didn't look like a live camera. Use the camera, not a photo or screen.";
  }
  if (reason === "STALE_CAPTURE") return "Hold still, then try again.";
  if (reason === "LOW_QUALITY" || reason === "LOW_SPOOF_QUALITY") {
    return "The image was too dark or unclear. Move somewhere brighter and try again.";
  }
  if (reason === "NO_SINGLE_FACE") {
    return "We need exactly one face in view. Make sure only you are in the frame.";
  }
  if (reason === "FACE_MISMATCH") {
    return "This doesn't match your saved face.";
  }
  return fallback || "We couldn't use that scan. Please try again.";
}

export type FaceReading = {
  faces: number;
  /** Face centre and width, as fractions of the frame. */
  cx: number;
  cy: number;
  size: number;
  /** True when part of the face is outside the frame. */
  cutOff: boolean;
  /** 0.5 = facing the camera; above = turned to their left, below = right. */
  yaw: number | null;
};
type Tracker = (video: HTMLVideoElement) => Promise<FaceReading | null>;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * On-device face tracking (MediaPipe, served from our own origin). Nothing
 * leaves the browser. Returns null when it can't load, so capture still works.
 */
let trackerPromise: Promise<Tracker | null> | null = null;
export function loadFaceTracker(): Promise<Tracker | null> {
  trackerPromise ??= (async () => {
    try {
      const { FaceLandmarker, FilesetResolver } = await import(
        "@mediapipe/tasks-vision"
      );
      const fileset = await FilesetResolver.forVisionTasks("/mediapipe");
      const landmarker = await FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: "/mediapipe/face_landmarker.task" },
        runningMode: "VIDEO",
        numFaces: 2,
      });
      let lastTime = -1;
      return async (video: HTMLVideoElement) => {
        const now = performance.now();
        if (now <= lastTime) return null;
        lastTime = now;
        const result = landmarker.detectForVideo(video, now);
        const faces = result.faceLandmarks.length;
        if (faces === 0)
          return { faces, cx: 0, cy: 0, size: 0, cutOff: false, yaw: null };
        const points = result.faceLandmarks[0];
        let minX = 1;
        let maxX = 0;
        let minY = 1;
        let maxY = 0;
        for (const point of points) {
          minX = Math.min(minX, point.x);
          maxX = Math.max(maxX, point.x);
          minY = Math.min(minY, point.y);
          maxY = Math.max(maxY, point.y);
        }
        const left = points[234];
        const right = points[454];
        const nose = points[1];
        const span = right.x - left.x;
        return {
          faces,
          cx: (minX + maxX) / 2,
          cy: (minY + maxY) / 2,
          size: maxX - minX,
          cutOff: minX < 0.01 || maxX > 0.99 || minY < 0.01 || maxY > 0.99,
          yaw: span > 0.01 ? (nose.x - left.x) / span : null,
        };
      };
    } catch {
      return null;
    }
  })();
  return trackerPromise;
}

function positionHint(reading: FaceReading | null): string | null {
  if (!reading) return null;
  if (reading.faces === 0)
    return "We can't see you. Make sure your whole face is in the circle";
  if (reading.faces > 1) return "Just you in the frame, please";
  if (reading.cutOff) return "Your whole face needs to be in view";
  if (reading.size < 0.2) return "Come a little closer";
  if (reading.size > 0.7) return "Move back a little";
  if (Math.abs(reading.cx - 0.5) > 0.2 || Math.abs(reading.cy - 0.5) > 0.22)
    return "Centre your face in the circle";
  return null;
}

export type GuideState = {
  /** What to tell the person right now. */
  message: string;
  /** Seconds left in the countdown, or null once capturing. */
  countdown: number | null;
  /** Overall progress 0..1. */
  progress: number;
  /** A gentle fix to make (position, angle); null when fine. */
  hint: string | null;
};

type Pose = {
  message: string;
  frames: number;
  /** Accepts a reading once the head is where we want it. */
  ready: (reading: FaceReading) => boolean;
  nudge: string;
};
const POSES: Pose[] = [
  {
    message: "Look straight at the camera",
    frames: 3,
    ready: (r) => r.yaw === null || Math.abs(r.yaw - 0.5) < 0.12,
    nudge: "Face the camera",
  },
  {
    message: "Slowly turn your head a little to the left",
    frames: 2,
    ready: (r) => r.yaw !== null && r.yaw > 0.6,
    nudge: "A little more",
  },
  {
    message: "Now a little to the right",
    frames: 2,
    ready: (r) => r.yaw !== null && r.yaw < 0.4,
    nudge: "A little more",
  },
];
const TOTAL_FRAMES = POSES.reduce((sum, pose) => sum + pose.frames, 0);

/**
 * Guided capture: a 3-2-1 countdown, a position check, then three poses so the
 * template sees more than one angle. Hints are gentle and every wait has a
 * time limit, so it never traps anyone; the server still has the final say.
 */
export async function captureGuided(
  video: HTMLVideoElement | null,
  onState: (state: GuideState) => void,
  isCancelled: () => boolean = () => false,
) {
  const trackerPromise = loadFaceTracker();
  let hint: string | null = null;
  const emit = (message: string, countdown: number | null, progress: number) =>
    onState({ message, countdown, progress, hint });
  const tracker = video ? await trackerPromise : null;

  for (let n = 3; n >= 1; n--) {
    emit("Centre your face in the circle", n, 0);
    if (video && tracker) {
      // Use the countdown to show position hints early.
      hint = positionHint(await tracker(video).catch(() => null));
      emit("Centre your face in the circle", n, 0);
    }
    await wait(1000);
    if (isCancelled()) return [];
  }

  // Wait (briefly) until the face is properly in view.
  if (video && tracker) {
    const deadline = Date.now() + 7000;
    while (Date.now() < deadline && !isCancelled()) {
      hint = positionHint(await tracker(video).catch(() => null));
      emit("Centre your face in the circle", null, 0);
      if (!hint) break;
      await wait(200);
    }
    hint = null;
  }

  const frames: Blob[] = [];
  for (const pose of POSES) {
    emit(pose.message, null, frames.length / TOTAL_FRAMES);
    if (video && tracker) {
      const deadline = Date.now() + 4500;
      let held = 0;
      while (Date.now() < deadline && !isCancelled()) {
        const reading = await tracker(video).catch(() => null);
        const problem = positionHint(reading);
        if (reading && reading.faces === 1 && !problem && pose.ready(reading)) {
          hint = null;
          held += 1;
          if (held >= 3) break;
        } else {
          held = 0;
          hint = problem ?? (reading?.faces === 1 ? pose.nudge : null);
        }
        emit(pose.message, null, frames.length / TOTAL_FRAMES);
        await wait(150);
      }
      hint = null;
    } else {
      await wait(1500);
    }
    for (let i = 0; i < pose.frames; i++) {
      if (isCancelled()) return [];
      frames.push(await captureFrame(video));
      emit(pose.message, null, frames.length / TOTAL_FRAMES);
      await wait(FRAME_GAP_MS);
    }
  }
  emit("Got it", null, 1);
  return frames;
}
