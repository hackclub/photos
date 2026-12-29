"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/kit";
import {
  cameraErrorMessage,
  captureError,
  captureGuided,
  type FaceTracking,
  type GuideState,
  loadFaceTracker,
  startFaceTracking,
} from "./capture";
import { FaceCamera } from "./FaceCamera";
import { FACE_PRIVACY, QrPrint } from "./FaceSetupView";

type Phase = "scan" | "camera";
export function FaceOnboarding({
  onScanned,
  onSkip,
  onCamera,
}: {
  /** Called once a scan is saved; the caller searches in the background. */
  onScanned: (scanId: string) => void;
  onSkip: () => void;
  /** The camera takes the stage, or gives it back. */
  onCamera: (on: boolean) => void;
}) {
  const [phase, setPhase] = useState<Phase>("scan");
  const [error, setError] = useState<string | null>(null);
  const [phone, setPhone] = useState<{ token: string; url: string } | null>(
    null,
  );
  const [cameraReady, setCameraReady] = useState(false);
  const [starting, setStarting] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [guide, setGuide] = useState<GuideState | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const trackingRef = useRef<FaceTracking | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cancelled = useRef(false);
  const phoneDone = useRef(false);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => {
      track.stop();
    });
    streamRef.current = null;
    setCameraReady(false);
  }, []);

  // Phone hand-off: the QR code is there from the first moment of this step.
  useEffect(() => {
    if (phase !== "scan" || phone) return;
    // You're already on your phone.
    if (!window.matchMedia("(min-width: 768px)").matches) return;
    let alive = true;
    (async () => {
      try {
        const response = await fetch("/api/face/capture-sessions", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ mode: "blur", autoSuggestions: true }),
        });
        const body = await response.json();
        if (!alive) return;
        if (!response.ok)
          throw new Error(
            body.error || "Couldn't make a code. Use this camera instead.",
          );
        setPhone({ token: body.token, url: body.url });
      } catch (failure) {
        if (alive)
          setError(
            failure instanceof Error
              ? failure.message
              : "Couldn't make a code. Use this camera instead.",
          );
      }
    })();
    return () => {
      alive = false;
    };
  }, [phase, phone]);

  useEffect(() => {
    if (!phone || phase !== "scan") return;
    let timer: number | undefined;
    let alive = true;
    const poll = async () => {
      try {
        const response = await fetch(
          `/api/face/capture-sessions/${phone.token}`,
          { cache: "no-store" },
        );
        const body = await response.json();
        if (!alive) return;
        if (response.status === 404) {
          setPhone(null);
          return;
        }
        if (body.status === "completed" && body.scanId) {
          phoneDone.current = true;
          onScanned(body.scanId);
          return;
        }
        if (body.status === "failed")
          setError(body.error || "That didn't work. Try again?");
      } catch {
        // keep polling
      }
      if (alive) timer = window.setTimeout(poll, 1500);
    };
    timer = window.setTimeout(poll, 1500);
    return () => {
      alive = false;
      if (timer) window.clearTimeout(timer);
    };
  }, [phone, phase, onScanned]);

  useEffect(() => {
    cancelled.current = false;
    return () => {
      cancelled.current = true;
      stopCamera();
    };
  }, [stopCamera]);

  useEffect(() => {
    if (cameraReady && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => {});
    }
  }, [cameraReady]);

  // The drawing on the preview; the scan reads the same tracking and starts by
  // itself.
  const begin = useEffectEvent(() => void runCapture());
  useEffect(() => {
    const video = videoRef.current;
    if (!cameraReady || !video) return;
    let stopped = false;
    let start: ReturnType<typeof setTimeout> | undefined;
    void startFaceTracking(video, canvasRef.current).then((tracking) => {
      if (stopped) return tracking.stop();
      trackingRef.current = tracking;
      start = setTimeout(begin, 500);
    });
    return () => {
      stopped = true;
      clearTimeout(start);
      trackingRef.current?.stop();
      trackingRef.current = null;
    };
  }, [cameraReady]);

  // Drop an unused phone link when leaving the step.
  useEffect(() => {
    return () => {
      if (phone && !phoneDone.current) {
        void fetch(`/api/face/capture-sessions/${phone.token}`, {
          method: "DELETE",
          keepalive: true,
        }).catch(() => {});
      }
    };
  }, [phone]);

  async function openCamera() {
    setError(null);
    setPhase("camera");
    onCamera(true);
    setStarting(true);
    void loadFaceTracker();
    try {
      streamRef.current = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: "user",
          width: { ideal: 1280 },
          height: { ideal: 960 },
        },
      });
      setCameraReady(true);
    } catch (failure) {
      setError(cameraErrorMessage(failure));
    } finally {
      setStarting(false);
    }
  }

  async function runCapture() {
    if (capturing) return;
    setCapturing(true);
    setError(null);
    try {
      const frames = await captureGuided(
        videoRef.current,
        (state) => {
          setGuide(state);
        },
        () => cancelled.current,
        trackingRef.current,
      );
      if (cancelled.current || frames.length === 0) return;
      const form = new FormData();
      frames.forEach((frame, index) => {
        form.append("frames", frame, `capture-${index}.jpg`);
      });
      form.append("highQuality", "true");
      form.append("autoSuggestions", "true");
      const response = await fetch("/api/face/scans", {
        method: "POST",
        body: form,
      });
      const body = await response.json();
      if (!response.ok) throw new Error(captureError(body.reason, body.error));
      stopCamera();
      onScanned(body.scan?.id);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "That didn't work. Try again?",
      );
    } finally {
      setCapturing(false);
      setGuide(null);
    }
  }

  if (phase === "camera") {
    return (
      <div key="camera" className="face-step flex flex-col items-center">
        <FaceCamera
          videoRef={videoRef}
          canvasRef={canvasRef}
          ready={cameraReady}
          starting={starting}
          guide={guide}
          className="w-[min(17rem,44dvh)]"
        />
        <div className="mt-4 flex min-h-20 flex-col items-center gap-3 text-center">
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          {capturing || starting ? null : (
            <div className="flex gap-2">
              <Button
                variant="ghost"
                onClick={() => {
                  stopCamera();
                  setError(null);
                  setPhase("scan");
                  onCamera(false);
                }}
              >
                Back
              </Button>
              {error ? (
                <Button
                  variant="primary"
                  onClick={() =>
                    void (cameraReady ? runCapture() : openCamera())
                  }
                >
                  Try again
                </Button>
              ) : null}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div key="scan" className="face-step max-w-md">
      <h1 className="lettering text-balance text-4xl leading-none md:text-5xl">
        Find photos of you?
      </h1>
      <p className="mt-3 text-[15px] text-ink-2">
        Show us your face and we'll look through every album.
        <span className="max-md:hidden">
          {" "}
          Point your phone here, or use this camera.
        </span>
      </p>
      <div className="max-md:hidden [&>*]:my-5">
        {error && !phone ? null : <QrPrint url={phone?.url} />}
      </div>
      {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
      <div className="mt-5 flex flex-wrap gap-2 max-md:justify-center">
        <Button variant="primary" size="lg" onClick={() => void openCamera()}>
          Scan my face
        </Button>
        <Button variant="ghost" size="lg" onClick={onSkip}>
          Not now
        </Button>
      </div>
      <p className="mt-5 text-pretty text-[13px] text-ink-3">{FACE_PRIVACY}</p>
    </div>
  );
}
