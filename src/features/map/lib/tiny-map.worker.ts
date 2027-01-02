import { drawTinyMap, type TinyMapRequest } from "./tiny-map";

self.onmessage = async (event: MessageEvent<TinyMapRequest>) => {
  const request = event.data;
  try {
    const canvas = new OffscreenCanvas(
      Math.round(request.width * request.dpr),
      Math.round(request.height * request.dpr),
    );
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No canvas");
    await drawTinyMap(ctx, request);
    const bitmap = canvas.transferToImageBitmap();
    self.postMessage({ key: request.key, bitmap }, { transfer: [bitmap] });
  } catch {
    self.postMessage({ key: request.key, bitmap: null });
  }
};
