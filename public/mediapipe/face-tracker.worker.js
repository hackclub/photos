// Classic worker: MediaPipe's WASM loader uses importScripts internally.
// The main thread can terminate this entire runtime on a slow/broken device.
let landmarker;
globalThis.onmessage = async ({ data }) => {
  try {
    if (data.type === "init") {
      globalThis.importScripts("/mediapipe/vision_bundle-1.3.0.js");
      const { FaceLandmarker, FilesetResolver } = globalThis.Vision;
      const [fileset, response] = await Promise.all([
        FilesetResolver.forVisionTasks("/mediapipe"),
        fetch("/mediapipe/face_landmarker.task?v=1.3.0"),
      ]);
      if (!response.ok) throw new Error("Face guide unavailable");
      // CPU in a worker works without a GPU canvas, including mobile Safari.
      landmarker = await FaceLandmarker.createFromOptions(fileset, {
        baseOptions: {
          modelAssetBuffer: new Uint8Array(await response.arrayBuffer()),
          delegate: "CPU",
        },
        runningMode: "VIDEO",
        numFaces: 2,
      });
      globalThis.postMessage({ type: "ready" });
    } else if (data.type === "frame" && landmarker) {
      try {
        const result = landmarker.detectForVideo(data.bitmap, data.timestamp);
        globalThis.postMessage({
          type: "reading",
          landmarks: result.faceLandmarks,
        });
      } finally {
        data.bitmap.close();
      }
    }
  } catch {
    globalThis.postMessage({ type: "failed" });
  }
};
