import { loadFaceTracker } from "./tracker";

export { loadFaceTracker } from "./tracker";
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
    ? "Your browser is blocking the camera. Allow it in the settings, then try again."
    : "The camera won't start.";
}

export function captureError(reason?: string, fallback?: string) {
  if (reason === "SPOOF") {
    return "That looked like a picture of someone, not a person. Try again?";
  }
  if (reason === "STALE_CAPTURE")
    return "Too blurry. Hold still and try again.";
  if (reason === "LOW_QUALITY" || reason === "LOW_SPOOF_QUALITY") {
    return "Too dark to see you. Try somewhere brighter.";
  }
  if (reason === "NO_SINGLE_FACE") {
    return "Make sure it's only you in the picture.";
  }
  if (reason === "FACE_MISMATCH") {
    return "That doesn't look like your last scan.";
  }
  return fallback || "That didn't work. Try again?";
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
  /** All landmarks (0..1), for drawing the live mesh. */
  points: { x: number; y: number }[];
};
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function positionHint(reading: FaceReading | null): string | null {
  if (!reading) return null;
  if (reading.faces === 0) return "Can't see you";
  if (reading.faces > 1) return "Just you, please";
  if (reading.cutOff) return "Get your whole face in";
  if (reading.size < 0.2) return "Come closer";
  if (reading.size > 0.7) return "Too close, back up a bit";
  if (Math.abs(reading.cx - 0.5) > 0.2 || Math.abs(reading.cy - 0.5) > 0.22)
    return "Get in the middle";
  return null;
}

export type FaceTracking = {
  available: boolean;
  latest: () => FaceReading | null;
  /** How much of the drawing is there, 0 to 1. */
  ink: number;
  /** The face it sees right now, as a little drawing. */
  stop: () => void;
};

// MediaPipe's landmark order for the lines worth drawing, in the order someone
// would draw them.
const LINES = [
  // the head
  [
    10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379,
    378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127,
    162, 21, 54, 103, 67, 109, 10,
  ],
  // eyebrows
  [70, 63, 105, 66, 107],
  [336, 296, 334, 293, 300],
  // eyes
  [
    33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7,
    33,
  ],
  [
    263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390,
    249, 263,
  ],
  // nose
  [6, 197, 195, 5, 4],
  [98, 97, 2, 326, 327],
  // mouth
  [
    61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84,
    181, 91, 146, 61,
  ],
];
const USED = [...new Set(LINES.flat())];
const TOTAL_POINTS = LINES.reduce((sum, line) => sum + line.length, 0);

/**
 * Draws over the picture like someone tracing a face with a pen. The camera's
 * reading comes ten times a second; the lines glide between those, so they stay
 * on your face at full frame rate.
 */
function createPen(canvas: HTMLCanvasElement, video: HTMLVideoElement) {
  const ctx = canvas.getContext("2d");
  /** x, y, x, y… by landmark, as fractions of the video. */
  const drawn = new Float32Array(478 * 2);
  let placed = false;
  let shade = 0;
  let ink = 0;
  let before = 0;
  let wide = 0;
  let tall = 0;
  const observer = new ResizeObserver(() => {
    // The canvas is measured here, not in every frame.
    wide = canvas.clientWidth;
    tall = canvas.clientHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(wide * dpr);
    canvas.height = Math.round(tall * dpr);
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  });
  observer.observe(canvas);
  return {
    draw(now: number, reading: FaceReading | null, wanted: number) {
      if (!ctx || !wide || !video.videoWidth) return;
      const dt = Math.min(80, now - before);
      before = now;
      const seen = reading?.faces === 1 && reading.points.length >= 468;
      if (seen) {
        const follow = placed ? 1 - Math.exp(-dt / 45) : 1;
        for (const i of USED) {
          const point = reading.points[i];
          drawn[i * 2] += (point.x - drawn[i * 2]) * follow;
          drawn[i * 2 + 1] += (point.y - drawn[i * 2 + 1]) * follow;
        }
        placed = true;
      }
      shade += ((seen ? 1 : 0) - shade) * (1 - Math.exp(-dt / 110));
      ink += (wanted - ink) * (1 - Math.exp(-dt / 220));
      ctx.clearRect(0, 0, wide, tall);
      if (!placed || shade < 0.02) return;
      const scale = Math.max(wide / video.videoWidth, tall / video.videoHeight);
      const ox = (wide - video.videoWidth * scale) / 2;
      const oy = (tall - video.videoHeight * scale) / 2;
      const sx = video.videoWidth * scale;
      const sy = video.videoHeight * scale;
      // The hand shakes a few times a second, not sixty.
      const beat = Math.floor(now / 130);
      const at = (i: number) => {
        const shake = Math.sin(i * 12.9 + beat * 4.1);
        return [
          ox + drawn[i * 2] * sx + shake * 1.1,
          oy + drawn[i * 2 + 1] * sy + Math.cos(i * 7.7 + beat * 2.3) * 1.1,
        ];
      };
      const trace = (upTo: number) => {
        let left = upTo * TOTAL_POINTS;
        ctx.beginPath();
        for (const line of LINES) {
          if (left < 2) break;
          const count = Math.min(line.length, Math.floor(left));
          let [px, py] = at(line[0]);
          ctx.moveTo(px, py);
          for (let k = 1; k < count; k++) {
            const [x, y] = at(line[k]);
            // Curves through the middles, so there are no corners.
            ctx.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
            px = x;
            py = y;
          }
          ctx.lineTo(px, py);
          left -= line.length;
        }
        ctx.stroke();
      };
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#f8f4e3";
      // A faint sketch of the whole face, then the pen goes over it.
      ctx.globalAlpha = shade * 0.38;
      ctx.lineWidth = 2;
      trace(1);
      if (ink > 0.01) {
        ctx.globalAlpha = shade;
        ctx.lineWidth = 5;
        trace(ink);
      }
      ctx.globalAlpha = 1;
    },
    stop() {
      observer.disconnect();
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    },
  };
}

/**
 * Runs the on-device tracker against a live video and (optionally) draws on
 * `canvas`. Safe to call when tracking can't load: `available` is false.
 */
export async function startFaceTracking(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement | null,
): Promise<FaceTracking> {
  // Return a usable handle immediately. ML is optional and may arrive later.
  let tracker: Awaited<ReturnType<typeof loadFaceTracker>> = null;
  let reading: FaceReading | null = null;
  let seenAt = 0;
  let stopped = false;
  let frame = 0;
  const FRESH_MS = 320;
  const schedule = () => {
    if (stopped) return;
    if ("requestVideoFrameCallback" in video) {
      (video as HTMLVideoElement).requestVideoFrameCallback(() => void loop());
    } else {
      window.setTimeout(() => void loop(), 33);
    }
  };
  const loop = async () => {
    if (stopped) return;
    if (tracker && video.readyState >= 2 && !video.paused) {
      const sourceWidth = video.videoWidth;
      const sourceHeight = video.videoHeight;
      const next = await tracker.detect(video).catch(() => null);
      if (
        sourceWidth !== video.videoWidth ||
        sourceHeight !== video.videoHeight
      ) {
        // Rotation / camera renegotiation invalidates the previous projection.
        reading = null;
        seenAt = 0;
      } else if (next) {
        reading = next;
        seenAt = Date.now();
      }
    }
    // At most ~10 inferences/sec; don't waste battery processing every frame.
    if (!stopped) window.setTimeout(schedule, 80);
  };
  const handle: FaceTracking = {
    get available() {
      return tracker !== null;
    },
    ink: 0,
    latest: () => (Date.now() - seenAt < 700 ? reading : null),
    stop: () => {
      stopped = true;
      cancelAnimationFrame(frame);
      tracker?.stop();
      pen?.stop();
    },
  };
  const pen = canvas ? createPen(canvas, video) : null;
  const draw = (now: number) => {
    if (stopped) return;
    frame = requestAnimationFrame(draw);
    pen?.draw(now, Date.now() - seenAt < FRESH_MS ? reading : null, handle.ink);
  };
  void loadFaceTracker().then((loaded) => {
    if (stopped) loaded?.stop();
    else {
      tracker = loaded;
      if (tracker) {
        void loop();
        if (pen) frame = requestAnimationFrame(draw);
      }
    }
  });
  return handle;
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
  /** Which way to look. */
  pose: "ahead" | "left" | "right";
};

type Pose = {
  message: string;
  way: GuideState["pose"];
  frames: number;
  /** Accepts a reading once the head is where we want it. */
  ready: (reading: FaceReading) => boolean;
  nudge: string;
};
const POSES: Pose[] = [
  {
    message: "Look right here",
    way: "ahead",
    frames: 3,
    ready: (r) => r.yaw === null || Math.abs(r.yaw - 0.5) < 0.12,
    nudge: "At the camera",
  },
  {
    message: "Turn a bit to the left",
    way: "left",
    frames: 2,
    ready: (r) => r.yaw !== null && r.yaw > 0.6,
    nudge: "Bit more",
  },
  {
    message: "Now to the right",
    way: "right",
    frames: 2,
    ready: (r) => r.yaw !== null && r.yaw < 0.4,
    nudge: "Bit more",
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
  tracking: FaceTracking | null = null,
) {
  let hint: string | null = null;
  let pose: GuideState["pose"] = "ahead";
  const emit = (
    message: string,
    countdown: number | null,
    progress: number,
  ) => {
    if (tracking) tracking.ink = progress;
    onState({ message, countdown, progress, hint, pose });
  };

  for (let n = 3; n >= 1; n--) {
    emit("Get your face in the picture", n, 0);
    if (tracking?.available) {
      // Use the countdown to show position hints early.
      hint = positionHint(tracking.latest());
      emit("Get your face in the picture", n, 0);
    }
    await wait(1000);
    if (isCancelled()) return [];
  }

  // Wait (briefly) until the face is properly in view.
  const live = tracking?.available && tracking.latest() ? tracking : null;
  if (live) {
    const deadline = Date.now() + 2000;
    while (Date.now() < deadline && !isCancelled()) {
      hint = positionHint(live.latest());
      emit("Get your face in the picture", null, 0);
      if (!hint) break;
      await wait(200);
    }
    hint = null;
  }

  const frames: Blob[] = [];
  for (const next of POSES) {
    pose = next.way;
    emit(next.message, null, frames.length / TOTAL_FRAMES);
    if (live?.latest()) {
      const deadline = Date.now() + 2000;
      let held = 0;
      while (Date.now() < deadline && !isCancelled()) {
        const reading = live.latest();
        const problem = positionHint(reading);
        if (reading && reading.faces === 1 && !problem && next.ready(reading)) {
          hint = null;
          held += 1;
          if (held >= 3) break;
        } else {
          held = 0;
          hint = problem ?? (reading?.faces === 1 ? next.nudge : null);
        }
        emit(next.message, null, frames.length / TOTAL_FRAMES);
        await wait(150);
      }
      hint = null;
    } else {
      await wait(1500);
    }
    for (let i = 0; i < next.frames; i++) {
      if (isCancelled()) return [];
      frames.push(await captureFrame(video));
      emit(next.message, null, frames.length / TOTAL_FRAMES);
      await wait(FRAME_GAP_MS);
    }
  }
  pose = "ahead";
  emit("Got it!", null, 1);
  await wait(450);
  return frames;
}
