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

type FaceBox = {
  boundingBox: { x: number; y: number; width: number; height: number };
};
type FaceDetectorLike = {
  detect: (source: HTMLVideoElement) => Promise<FaceBox[]>;
};

function createDetector(): FaceDetectorLike | null {
  const Detector = (
    globalThis as unknown as {
      FaceDetector?: new (options?: {
        fastMode?: boolean;
        maxDetectedFaces?: number;
      }) => FaceDetectorLike;
    }
  ).FaceDetector;
  try {
    return Detector
      ? new Detector({ fastMode: true, maxDetectedFaces: 2 })
      : null;
  } catch {
    return null;
  }
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Light positioning check. Uses the browser's FaceDetector when it exists and
 * simply passes through when it does not, so it never blocks anyone.
 */
async function waitForPosition(
  video: HTMLVideoElement,
  detector: FaceDetectorLike | null,
  onHint: (hint: string | null) => void,
  isCancelled: () => boolean,
) {
  if (!detector) return;
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline && !isCancelled()) {
    try {
      const faces = await detector.detect(video);
      if (faces.length === 0) onHint("We can't see your face yet");
      else if (faces.length > 1) onHint("Only one face, please");
      else {
        const { x, y, width, height } = faces[0].boundingBox;
        const cx = (x + width / 2) / video.videoWidth;
        const cy = (y + height / 2) / video.videoHeight;
        const size = width / video.videoWidth;
        if (size < 0.22) onHint("Move a little closer");
        else if (size > 0.75) onHint("Move back a little");
        else if (Math.abs(cx - 0.5) > 0.18 || Math.abs(cy - 0.5) > 0.2)
          onHint("Centre your face in the circle");
        else {
          onHint(null);
          return;
        }
      }
    } catch {
      return;
    }
    await wait(250);
  }
  onHint(null);
}

export type GuideState = {
  /** What to tell the person right now. */
  message: string;
  /** Seconds left in the countdown, or null once capturing. */
  countdown: number | null;
  /** Overall progress 0..1. */
  progress: number;
  /** Something to fix (positioning); empty when fine. */
  hint: string | null;
};

const POSES = [
  { message: "Look straight at the camera", frames: 3, settle: 400 },
  {
    message: "Slowly turn your head a little to the left",
    frames: 2,
    settle: 1300,
  },
  { message: "Now a little to the right", frames: 2, settle: 1700 },
] as const;
const TOTAL_FRAMES = POSES.reduce((sum, pose) => sum + pose.frames, 0);

/**
 * Guided capture: a 3-2-1 countdown, a light positioning check, then three
 * poses so the template sees more than one angle. Not strict like Face ID.
 */
export async function captureGuided(
  video: HTMLVideoElement | null,
  onState: (state: GuideState) => void,
  isCancelled: () => boolean = () => false,
) {
  const detector = createDetector();
  let hint: string | null = null;
  const emit = (message: string, countdown: number | null, progress: number) =>
    onState({ message, countdown, progress, hint });

  for (let n = 3; n >= 1; n--) {
    emit("Centre your face in the circle", n, 0);
    await wait(1000);
    if (isCancelled()) return [];
  }
  if (video) {
    await waitForPosition(
      video,
      detector,
      (next) => {
        hint = next;
        emit("Centre your face in the circle", null, 0);
      },
      isCancelled,
    );
  }
  const frames: Blob[] = [];
  for (const pose of POSES) {
    emit(pose.message, null, frames.length / TOTAL_FRAMES);
    await wait(pose.settle);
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
