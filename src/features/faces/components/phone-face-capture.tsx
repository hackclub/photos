"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Button } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/loading-spinner";
import {
  captureError,
  captureGuided,
  type FaceTracking,
  type GuideState,
  loadFaceTracker,
  startFaceTracking,
} from "@/features/faces/lib/capture";
import { Doodle, type Mood } from "./doodle";
import { FaceCamera } from "./face-camera";
import { FACE_PRIVACY } from "./face-setup-view";

type CaptureInfo = {
  status: "created" | "opened" | "processing" | "completed" | "failed";
  eventName: string;
  /** Whose account the face is saved to. */
  handle: string | null;
  mode: "filter" | "blur";
  error?: string;
};

export default function PhoneFaceCapture({ token }: { token: string }) {
  const [info, setInfo] = useState<CaptureInfo | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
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

  useEffect(() => {
    let cancelled = false;
    async function open() {
      const response = await fetch(`/api/face/capture-sessions/${token}`);
      if (!response.ok) {
        if (response.status === 404) {
          if (!cancelled) setExpired(true);
          return;
        }
        throw new Error("Couldn't check this link.");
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
    void open().catch(() => setError("Couldn't open this link."));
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
        setError("The camera won't start.");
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

  // The scan starts by itself once you're on screen.
  const begin = useEffectEvent(() => void completeCapture());
  useEffect(() => {
    if (!previewReady) return;
    const start = setTimeout(begin, 500);
    return () => clearTimeout(start);
  }, [previewReady]);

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
      setError("This browser can't use the camera.");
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
          ? "Your browser is blocking the camera. Allow it, then try again."
          : "The camera won't start.",
      );
    } finally {
      if (generation === cameraGeneration.current) setCameraStarting(false);
    }
  }

  async function completeCapture() {
    if (captureBusy.current) return;
    if (!videoRef.current?.videoWidth || !previewReady) {
      setError("The camera isn't ready yet. Try again.");
      return;
    }
    captureBusy.current = true;
    setCapturing(true);
    setError(null);
    try {
      const generation = cameraGeneration.current;
      const frames = await captureGuided(
        videoRef.current,
        setGuide,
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
          ? "That took too long. Try again?"
          : captureFailure instanceof Error
            ? captureFailure.message
            : "That didn't work. Try again?",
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
        mood="oops"
        title="This code ran out"
        text="Make a new one on your computer."
      />
    );
  }

  if (!info) {
    return error ? (
      <PageState mood="oops" title="No luck" text={error} action="Try again" />
    ) : (
      <PageState loading title="One sec" />
    );
  }

  if (info.status === "completed") {
    return (
      <PageState
        mood="happy"
        title="Done!"
        text="Your photos are on your computer. You can close this."
      />
    );
  }

  if (info.status === "failed") {
    return (
      <PageState
        mood="oops"
        title="Hmm, that didn't work"
        text={info.error || "Make a new code on your computer."}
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
    return <PageState loading title="Got it, one sec" />;
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-canvas px-6 pb-[max(1.5rem,var(--safe-bottom))] pt-[max(1.5rem,var(--safe-top))] text-ink">
      {!cameraReady ? (
        <section
          key="start"
          className="face-step flex max-w-sm flex-col items-center text-center"
        >
          <Doodle className="size-40" mood={error ? "oops" : "hi"} />
          <h1 className="lettering mt-6 text-4xl leading-tight">
            Find photos of you
          </h1>
          <p className="mt-2 text-[15px] text-ink-2">
            {info.eventName
              ? `Show us your face and we'll look through ${info.eventName}.`
              : "Show us your face and we'll find the photos you're in."}
          </p>
          {info.handle ? (
            <p className="mt-4 text-pretty text-[15px] font-semibold text-ink">
              This saves your face to @{info.handle}. Not you? Close this page.
            </p>
          ) : null}
          {error ? <p className="mt-4 text-sm text-danger">{error}</p> : null}
          <Button
            variant="primary"
            size="lg"
            onClick={() => void startCamera()}
            disabled={cameraStarting}
            className="mt-7"
          >
            {cameraStarting ? "Opening it" : "Open the camera"}
          </Button>
          <p className="mt-8 text-pretty text-[13px] text-ink-3">
            {FACE_PRIVACY}
          </p>
        </section>
      ) : (
        <section
          key="camera"
          className="face-step flex w-full flex-col items-center"
        >
          <FaceCamera
            videoRef={videoRef}
            canvasRef={canvasRef}
            ready={previewReady}
            starting={!previewReady}
            guide={guide}
            className="w-[min(20rem,50dvh)] max-w-full"
          />
          <div className="mt-6 flex min-h-16 flex-col items-center gap-3">
            {error ? <p className="text-sm text-danger">{error}</p> : null}
            {error && !capturing ? (
              <Button
                variant="primary"
                size="lg"
                onClick={() => void completeCapture()}
              >
                Try again
              </Button>
            ) : null}
          </div>
        </section>
      )}
    </main>
  );
}

function PageState({
  title,
  text,
  action,
  mood = "hi",
  loading = false,
  onAction,
}: {
  title: string;
  text?: string;
  action?: string;
  mood?: Mood;
  loading?: boolean;
  onAction?: () => void;
}) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas p-6 text-center text-ink">
      <div className="face-step flex max-w-sm flex-col items-center">
        {loading ? (
          <LoadingSpinner size="xl" />
        ) : (
          <Doodle className="size-40" mood={mood} />
        )}
        <h1 className="lettering mt-6 text-4xl leading-tight">{title}</h1>
        {text ? <p className="mt-2 text-[15px] text-ink-2">{text}</p> : null}
        {action ? (
          <Button
            variant="primary"
            size="lg"
            onClick={onAction ?? (() => window.location.reload())}
            className="mt-7"
          >
            {action}
          </Button>
        ) : null}
      </div>
    </main>
  );
}
