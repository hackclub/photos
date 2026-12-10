"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import {
  captureError,
  captureGuided,
  type FaceTracking,
  type GuideState,
  loadFaceTracker,
  startFaceTracking,
} from "./capture";
import { FaceCamera } from "./FaceCamera";

type CaptureInfo = {
  status: "created" | "opened" | "processing" | "completed" | "failed";
  eventName: string;
  mode: "filter" | "blur";
  error?: string;
};

export default function PhoneFaceCapture({ token }: { token: string }) {
  const [info, setInfo] = useState<CaptureInfo | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [captureProgress, setCaptureProgress] = useState(0);
  const [guide, setGuide] = useState<GuideState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const trackingRef = useRef<FaceTracking | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraGeneration = useRef(0);
  const stopCameraEvent = useEffectEvent(stopCamera);

  // biome-ignore lint/correctness/useExhaustiveDependencies: Effect Events stay out of dependency arrays.
  useEffect(() => {
    let cancelled = false;
    async function open() {
      const response = await fetch(`/api/face/capture-sessions/${token}`);
      if (!response.ok) {
        if (response.status === 404) {
          if (!cancelled) setExpired(true);
          return;
        }
        throw new Error("Could not check this link.");
      }
      const body = (await response.json()) as CaptureInfo;
      if (cancelled) return;
      setInfo(body);
      if (body.status === "completed" || body.status === "failed") return;
      await fetch(`/api/face/capture-sessions/${token}/opened`, {
        method: "POST",
      });
    }
    void open().catch(() => setError("Could not open this link."));
    return () => {
      cancelled = true;
      stopCameraEvent();
    };
  }, [token]);

  useEffect(() => {
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!cameraReady || !video || !stream) return;
    video.srcObject = stream;
    void video.play().catch(() => {
      cameraGeneration.current++;
      stream.getTracks().forEach((track) => {
        track.stop();
      });
      streamRef.current = null;
      setCameraReady(false);
      setCameraStarting(false);
      setError("The camera could not start.");
    });
  }, [cameraReady]);

  // Live face mesh on the preview; capture reads the same tracking.
  useEffect(() => {
    const video = videoRef.current;
    if (!cameraReady || !video) return;
    let stopped = false;
    void startFaceTracking(video, canvasRef.current).then((tracking) => {
      if (stopped) tracking.stop();
      else trackingRef.current = tracking;
    });
    return () => {
      stopped = true;
      trackingRef.current?.stop();
      trackingRef.current = null;
    };
  }, [cameraReady]);

  useEffect(() => {
    if (info?.status !== "processing") return;
    let cancelled = false;
    let timer: number | undefined;
    async function poll() {
      try {
        const response = await fetch(`/api/face/capture-sessions/${token}`, {
          cache: "no-store",
        });
        if (!response.ok) throw new Error();
        const body = (await response.json()) as CaptureInfo;
        if (cancelled) return;
        setInfo(body);
        if (body.status === "processing") {
          timer = window.setTimeout(poll, 1000);
        }
      } catch {
        if (!cancelled) timer = window.setTimeout(poll, 2000);
      }
    }
    timer = window.setTimeout(poll, 1000);
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [info?.status, token]);

  function stopCamera() {
    cameraGeneration.current++;
    streamRef.current?.getTracks().forEach((track) => {
      track.stop();
    });
    streamRef.current = null;
    setCameraReady(false);
    setCameraStarting(false);
  }

  async function startCamera() {
    void loadFaceTracker();
    setError(null);
    setCameraStarting(true);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraStarting(false);
      setError("This browser cannot use the camera.");
      return;
    }
    const generation = ++cameraGeneration.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: "user",
          width: { ideal: 1280 },
          height: { ideal: 960 },
        },
      });
      if (generation !== cameraGeneration.current) {
        stream.getTracks().forEach((track) => {
          track.stop();
        });
        return;
      }
      streamRef.current = stream;
      setCameraReady(true);
    } catch (cameraError) {
      const denied =
        cameraError instanceof DOMException &&
        cameraError.name === "NotAllowedError";
      setError(
        denied
          ? "Allow camera access, then try again."
          : "The camera could not start.",
      );
    } finally {
      setCameraStarting(false);
    }
  }

  async function completeCapture() {
    if (!streamRef.current?.getVideoTracks()[0] || capturing) return;
    setCapturing(true);
    setError(null);
    try {
      const generation = cameraGeneration.current;
      setCaptureProgress(0);
      const frames = await captureGuided(
        videoRef.current,
        (state) => {
          setGuide(state);
          setCaptureProgress(state.progress);
        },
        () => generation !== cameraGeneration.current,
        trackingRef.current,
      );
      if (generation !== cameraGeneration.current) return;
      stopCamera();
      const form = new FormData();
      frames.forEach((frame, index) => {
        form.append("frames", frame, `phone-capture-${index}.jpg`);
      });
      const response = await fetch("/api/face/scans", {
        method: "POST",
        headers: { "x-face-capture-token": token },
        body: form,
      });
      const body = await response.json();
      if (!response.ok) {
        const message = captureError(body.reason, body.error);
        setInfo((current) =>
          current ? { ...current, status: "failed", error: message } : current,
        );
        throw new Error(message);
      }
      setInfo((current) =>
        current ? { ...current, status: "completed" } : current,
      );
    } catch (captureFailure) {
      setError(
        captureFailure instanceof Error
          ? captureFailure.message
          : "We could not use that scan.",
      );
    } finally {
      setCapturing(false);
    }
  }

  if (expired) {
    return (
      <PageState
        title="This link expired"
        text="Make a new QR code on your computer."
      />
    );
  }

  if (!info) {
    return error ? (
      <PageState title="Could not connect" text={error} action="Try again" />
    ) : (
      <PageState loading title="Opening camera setup" />
    );
  }

  if (info.status === "completed") {
    return <PageState title="Done" text="Go back to your computer." />;
  }

  if (info.status === "failed") {
    return (
      <PageState
        title="That did not work"
        text={
          info.error || "Make a new QR code on your computer and try again."
        }
      />
    );
  }

  if ((capturing && !cameraReady) || info.status === "processing") {
    return <PageState loading title="Checking your face" />;
  }

  return (
    <main className="min-h-dvh bg-canvas px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))] text-ink">
      <div className="mx-auto flex min-h-[calc(100dvh-2.5rem)] max-w-md flex-col">
        <p className="text-sm font-medium text-ink-3">Hack Club Photos</p>

        {!cameraReady ? (
          <section className="face-step flex flex-1 flex-col justify-center py-12">
            <h1 className="mt-3 text-3xl font-semibold tracking-tight">
              Use your front camera
            </h1>
            <p className="mt-3 text-sm leading-6 text-ink-2">
              {info.eventName
                ? `A short live scan so we can find you in ${info.eventName}.`
                : "A short live scan so we can find photos of you."}{" "}
              Your face data is never used to train AI.
            </p>
            {error ? (
              <p className="mt-5 text-sm text-red-400">{error}</p>
            ) : null}
            <button
              type="button"
              onClick={() => void startCamera()}
              disabled={cameraStarting}
              className="mt-8 min-h-12 w-full rounded-ctl bg-ink px-6 font-medium text-canvas transition-colors hover:opacity-90 disabled:opacity-50"
            >
              {cameraStarting ? "Opening camera..." : "Open camera"}
            </button>
          </section>
        ) : (
          <section className="face-step flex flex-1 flex-col pt-8">
            <h1 className="mt-3 text-2xl font-semibold">
              {capturing && guide ? guide.message : "Ready when you are"}
            </h1>
            <p className="mt-2 min-h-5 text-sm text-ink-2" aria-live="polite">
              {capturing && guide
                ? (guide.hint ??
                  (guide.countdown
                    ? `Starting in ${guide.countdown}…`
                    : "Keep your face in the circle"))
                : "Press the button, then follow the prompts. It takes a few seconds."}
            </p>
            <FaceCamera
              videoRef={videoRef}
              canvasRef={canvasRef}
              ready={cameraReady}
              starting={cameraStarting}
              progress={captureProgress}
              className="my-8 w-72 max-w-full"
            />
            {error ? (
              <p className="mt-3 text-sm text-red-400">{error}</p>
            ) : null}
            <button
              type="button"
              onClick={() => void completeCapture()}
              disabled={capturing}
              className="mt-4 min-h-12 w-full rounded-ctl bg-ink px-6 font-medium text-canvas transition-colors hover:opacity-90 disabled:opacity-50"
            >
              {capturing ? "Capturing…" : "Start scan"}
            </button>
            <button
              type="button"
              disabled={capturing}
              onClick={stopCamera}
              className="mt-3 min-h-11 text-sm text-ink-2 hover:text-ink"
            >
              Turn off camera
            </button>
          </section>
        )}
      </div>
    </main>
  );
}

function PageState({
  title,
  text,
  action,
  loading = false,
}: {
  title: string;
  text?: string;
  action?: string;
  loading?: boolean;
}) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas p-6 text-center text-ink">
      <div className="face-step max-w-sm">
        {loading ? (
          <div className="mb-6 flex justify-center">
            <LoadingSpinner size="xl" />
          </div>
        ) : null}
        <h1 className="text-2xl font-semibold">{title}</h1>
        {text ? <p className="mt-2 text-ink-2">{text}</p> : null}
        {action ? (
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 min-h-12 rounded-ctl bg-ink px-6 font-medium text-canvas"
          >
            {action}
          </button>
        ) : null}
      </div>
    </main>
  );
}
