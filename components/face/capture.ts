export const FRAME_COUNT = 6;
const FRAME_GAP_MS = 350;

export function captureFrame(video: HTMLVideoElement | null): Promise<Blob> {
  if (!video?.videoWidth || !video.videoHeight) {
    return Promise.reject(new Error("Camera is not ready"));
  }
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  const context = canvas.getContext("2d");
  if (!context) return Promise.reject(new Error("Your browser could not capture a frame. Try another browser."));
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
