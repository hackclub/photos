const TIMEOUT_MS = 15_000;
const LONGEST_SIDE = 720;

/**
 * A still from a video, made by letting the browser play to it. Streams, so a
 * huge file never has to fit in memory.
 */
export async function videoStill(src: string, signal: AbortSignal) {
  const video = document.createElement("video");
  const limit = AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]);
  const until = (event: "loadeddata" | "seeked") =>
    new Promise<void>((resolve, reject) => {
      const options = { once: true, signal: limit };
      video.addEventListener(event, () => resolve(), options);
      video.addEventListener("error", () => reject(video.error), options);
      limit.addEventListener("abort", () => reject(limit.reason), {
        once: true,
      });
    });
  try {
    limit.throwIfAborted();
    const loaded = until("loadeddata");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = src;
    await loaded;
    const { duration, videoWidth: width, videoHeight: height } = video;
    if (!width || !height) return null;
    const there = until("seeked");
    // Not the very first frame: that's often black.
    video.currentTime = duration > 2 ? 1 : (duration || 0) / 2;
    await there;
    const scale = Math.min(1, LONGEST_SIDE / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    canvas
      .getContext("2d", { alpha: false })
      ?.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.7),
    );
    return blob && { blob, width, height };
  } finally {
    video.removeAttribute("src");
    video.load();
  }
}
