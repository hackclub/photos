"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { messageOf } from "./api";
import {
  cameraErrorMessage,
  captureGuided,
  type GuideState,
  loadFaceTracker,
  startFaceTracking,
} from "./capture";

const SETTLE_MS = 500;
const PICTURE = { width: { ideal: 1280 }, height: { ideal: 960 } };

/**
 * One scan, from turning on the camera to sending the pictures. It starts by
 * itself: you've said yes twice by then, to us and to the browser.
 */
export function useFaceScan<T>({
  send,
  onSent,
}: {
  send: (frames: Blob[], signal: AbortSignal) => Promise<T>;
  onSent: (result: T) => void;
}) {
  const [camera, setCamera] = useState<"off" | "starting" | "on">("off");
  /** There's a picture to see. */
  const [live, setLive] = useState(false);
  const [sending, setSending] = useState(false);
  const [guide, setGuide] = useState<GuideState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const session = useRef<AbortController | null>(null);

  useEffect(() => () => session.current?.abort(), []);

  const stop = () => {
    session.current?.abort();
    setCamera("off");
    setLive(false);
    setSending(false);
    setGuide(null);
    setError(null);
  };

  const openCamera = async (signal: AbortSignal) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("This browser can't use the camera.");
    }
    const stream = await navigator.mediaDevices
      .getUserMedia({ audio: false, video: { facingMode: "user", ...PICTURE } })
      .catch((failure) => {
        throw new Error(cameraErrorMessage(failure));
      });
    const release = () => {
      for (const track of stream.getTracks()) track.stop();
    };
    if (signal.aborted) release();
    else signal.addEventListener("abort", release, { once: true });
    return { stream, release };
  };

  const start = async () => {
    stop();
    const mine = new AbortController();
    session.current = mine;
    const { signal } = mine;
    setCamera("starting");
    // Gets ready while the browser asks about the camera.
    void loadFaceTracker();
    try {
      const { stream, release } = await openCamera(signal);
      if (signal.aborted) return;
      // The video may only be there now.
      flushSync(() => setCamera("on"));
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play().catch((failure) => {
        throw new Error(cameraErrorMessage(failure));
      });
      if (signal.aborted) return;
      setLive(true);
      const tracking = await startFaceTracking(video, canvasRef.current);
      signal.addEventListener("abort", tracking.stop, { once: true });
      await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
      const frames = await captureGuided(
        video,
        setGuide,
        () => signal.aborted,
        tracking,
      );
      tracking.stop();
      release();
      if (signal.aborted || frames.length === 0) return;
      setSending(true);
      const result = await send(frames, signal);
      if (!signal.aborted) onSent(result);
    } catch (failure) {
      if (!signal.aborted) setError(messageOf(failure));
    } finally {
      if (!signal.aborted) {
        setCamera("off");
        setLive(false);
        setSending(false);
        setGuide(null);
      }
      mine.abort();
    }
  };

  return {
    camera,
    sending,
    error,
    start,
    stop,
    /** For the FaceCamera. */
    preview: { videoRef, canvasRef, live, starting: camera !== "off", guide },
  };
}
