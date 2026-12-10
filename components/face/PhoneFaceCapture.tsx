"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Button } from "@/components/ui/kit";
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
import { FaceIdIcon } from "./FaceIdIcon";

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
  const [previewReady, setPreviewReady] = useState(false);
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
  const captureBusy = useRef(false);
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
      // Warm optional guidance while the person reads / grants camera access.
      void loadFaceTracker();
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
    void video
      .play()
      .then(() => {
        if (streamRef.current === stream) setPreviewReady(true);
      })
      .catch(() => {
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
    trackingRef.current?.stop();
    trackingRef.current = null;
    setPreviewReady(false);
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
      if (generation !== cameraGeneration.current) return;
      const denied =
        cameraError instanceof DOMException &&
        cameraError.name === "NotAllowedError";
      setError(
        denied
          ? "Allow camera access, then try again."
          : "The camera could not start.",
      );
    } finally {
      if (generation === cameraGeneration.current) setCameraStarting(false);
    }
  }

  async function completeCapture() {
    if (captureBusy.current) return;
    if (!videoRef.current?.videoWidth || !previewReady) {
      setError("The camera is still getting ready. Try again in a moment.");
      return;
    }
    captureBusy.current = true;
    setCapturing(true);
    setGuide({
      message: "Centre your face in the circle",
      countdown: 3,
      progress: 0,
      hint: null,
    });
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
      if (generation !== cameraGeneration.current || !frames.length) return;
      stopCamera();
      const form = new FormData();
      frames.forEach((frame, index) => {
        form.append("frames", frame, `phone-capture-${index}.jpg`);
      });
      const response = await fetch("/api/face/scans", {
        method: "POST",
        headers: { "x-face-capture-token": token },
        body: form,
        signal: AbortSignal.timeout(45_000),
      });
      const body = await response.json();
      if (!response.ok) {
        if (response.status === 404 || response.status === 409) {
          setExpired(true);
          return;
        }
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
        captureFailure instanceof DOMException &&
          captureFailure.name === "TimeoutError"
          ? "Checking the scan took too long. Reopen the camera and try again."
          : captureFailure instanceof Error
            ? captureFailure.message
            : "We could not use that scan.",
      );
    } finally {
      captureBusy.current = false;
      setCapturing(false);
      setGuide(null);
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
    return (
      <PageState
        title="You're all set"
        text="Your scan is saved. You can go back to your computer."
      />
    );
  }

  if (info.status === "failed") {
    return (
      <PageState
        title="That did not work"
        text={
          info.error || "Make a new QR code on your computer and try again."
        }
        action="Try again"
        onAction={() => {
          setInfo((current) =>
            current
              ? { ...current, status: "opened", error: undefined }
              : current,
          );
          setError(null);
          void startCamera();
        }}
      />
    );
  }

  if ((capturing && !cameraReady) || info.status === "processing") {
    return <PageState loading title="Checking your face" />;
  }

  return (
    <main className="min-h-dvh bg-surface px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))] text-ink">
      <div className="mx-auto flex min-h-[calc(100dvh-3rem)] max-w-md flex-col">
        <p className="text-sm font-medium text-ink-3">Hack Club Photos</p>

        {!cameraReady ? (
          <section className="face-step flex flex-1 flex-col items-center justify-center py-8 text-center">
            <FaceIdIcon className="h-28 w-28" />
            <h1 className="mt-8 text-[26px] font-semibold tracking-tight">
              Find the photos of you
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
            <Button
              variant="primary"
              onClick={() => void startCamera()}
              disabled={cameraStarting}
              className="mt-8 h-12 w-full rounded-xl"
            >
              {cameraStarting ? "Opening camera..." : "Open camera"}
            </Button>
            <p className="mt-5 text-xs leading-5 text-ink-3">
              We don't keep the images from your scan or use them to train AI. A
              private face template is saved to find your photos.
            </p>
          </section>
        ) : (
          <section className="face-step flex flex-1 flex-col items-center pt-6 text-center">
            <h1 className="min-h-16 max-w-xs text-[22px] font-semibold leading-snug tracking-tight">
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
              className="my-6 w-[min(18rem,65svh)] max-w-full"
            />
            {error ? (
              <p className="mt-3 text-sm text-red-400">{error}</p>
            ) : null}
            <Button
              variant="primary"
              onClick={() => void completeCapture()}
              disabled={capturing || !previewReady}
              className="mt-auto h-12 w-full rounded-xl"
            >
              {capturing
                ? "Capturing…"
                : !previewReady
                  ? "Starting camera…"
                  : "Start scan"}
            </Button>
            <Button
              variant="ghost"
              disabled={capturing}
              onClick={stopCamera}
              className="mt-2 min-h-11 w-full"
            >
              Turn off camera
            </Button>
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
  onAction,
}: {
  title: string;
  text?: string;
  action?: string;
  loading?: boolean;
  onAction?: () => void;
}) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas p-6 text-center text-ink">
      <div className="face-step max-w-sm">
        <FaceIdIcon className="mb-8 h-28 w-28" />
        {loading ? <LoadingSpinner size="sm" label={title} /> : null}
        <h1 className="text-2xl font-semibold">{title}</h1>
        {text ? <p className="mt-2 text-ink-2">{text}</p> : null}
        {action ? (
          <Button
            variant="primary"
            onClick={onAction ?? (() => window.location.reload())}
            className="mt-6 min-h-12 w-full rounded-xl"
          >
            {action}
          </Button>
        ) : null}
      </div>
    </main>
  );
}
