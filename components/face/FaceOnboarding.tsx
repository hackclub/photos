"use client";

import { IconDeviceDesktop, IconShieldLock } from "@tabler/icons-react";
import { QRCodeSVG } from "qrcode.react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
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
import { FaceIdIcon } from "./FaceIdIcon";

type Phase = "scan" | "camera";
/** Seconds remaining while `active`; resets whenever `active` turns on. */
function useCountdown(active: boolean, seconds: number) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    if (!active) return;
    setLeft(seconds);
    const id = window.setInterval(
      () => setLeft((n) => Math.max(0, n - 1)),
      1000,
    );
    return () => window.clearInterval(id);
  }, [active, seconds]);
  return left;
}

export function FaceOnboarding({
  onScanned,
  onSkip,
}: {
  /** Called once a scan is saved; the caller searches in the background. */
  onScanned: (scanId: string) => void;
  onSkip: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("scan");
  const [error, setError] = useState<string | null>(null);
  const [skipStage, setSkipStage] = useState<0 | 1>(0);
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

  const firstLock = useCountdown(phase === "scan" && skipStage === 0, 5);
  const secondLock = useCountdown(phase === "scan" && skipStage === 1, 2);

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
        if (!response.ok) throw new Error(body.error || "No QR code right now");
        setPhone({ token: body.token, url: body.url });
      } catch (failure) {
        if (alive)
          setError(
            failure instanceof Error ? failure.message : "No QR code right now",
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
          setError(body.error || "That scan didn't work. Try again.");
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
        setGuide,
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
          : "That scan didn't work. Try again.",
      );
    } finally {
      setCapturing(false);
      setGuide(null);
    }
  }

  const privacy = (
    <p className="flex items-start justify-center gap-2 text-center text-xs leading-5 text-ink-3">
      <IconShieldLock
        size={14}
        className="mt-0.5 shrink-0"
        aria-hidden="true"
      />
      <span>
        We don&apos;t keep the image from your scan and never use it to train
        AI. Only a private face template is stored, so we can find you.
      </span>
    </p>
  );

  if (phase === "camera") {
    return (
      <div className="space-y-4 text-center">
        <div>
          <h2 className="text-base font-semibold text-ink">
            {capturing && guide ? guide.message : "Ready when you are"}
          </h2>
          <p className="mt-1 min-h-5 text-sm text-ink-2" aria-live="polite">
            {capturing && guide
              ? (guide.hint ??
                (guide.countdown
                  ? `Starting in ${guide.countdown}…`
                  : "Keep your face in the circle"))
              : "Press start, then follow the prompts. It takes a few seconds."}
          </p>
        </div>
        <FaceCamera
          videoRef={videoRef}
          canvasRef={canvasRef}
          ready={cameraReady}
          starting={starting}
          progress={guide?.progress ?? 0}
          className="w-60"
        />
        {error ? <p className="text-sm text-red-400">{error}</p> : null}
        <div className="flex gap-2">
          <Button
            className="flex-1"
            disabled={capturing}
            onClick={() => {
              stopCamera();
              setError(null);
              setPhase("scan");
            }}
          >
            Back
          </Button>
          <Button
            variant="primary"
            className="flex-1"
            disabled={!cameraReady || capturing}
            onClick={() => void runCapture()}
          >
            {capturing ? "Capturing…" : "Start scan"}
          </Button>
        </div>
      </div>
    );
  }

  // phase === "scan": QR code straight away
  if (skipStage === 1) {
    return (
      <div className="space-y-5 text-center">
        <FaceIdIcon />
        <div>
          <h2 className="text-base font-semibold text-ink">Are you sure?</h2>
          <p className="mt-1 text-sm text-ink-2">
            We&apos;d really love to show you your photos. You&apos;ll be so
            happy you did it, and it takes about ten seconds.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <Button variant="primary" onClick={() => setSkipStage(0)}>
            Okay, scan my face
          </Button>
          <Button variant="ghost" disabled={secondLock > 0} onClick={onSkip}>
            {secondLock > 0 ? `Skip anyway (${secondLock})` : "Skip anyway"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="space-y-3 text-center">
        <FaceIdIcon />
        <div>
          <h2 className="text-base font-semibold text-ink">
            Find the photos of you
          </h2>
          <p className="mt-1 text-sm text-ink-2">
            Scan your face and we&apos;ll show you photos of you from albums
            across Hack Club.
          </p>
        </div>
      </div>
      <div className="flex flex-col items-center gap-2">
        <div className="flex h-44 w-44 items-center justify-center rounded-2xl bg-white p-3">
          {phone ? (
            <QRCodeSVG value={phone.url} size={152} />
          ) : error ? null : (
            <LoadingSpinner size="lg" />
          )}
        </div>
        <p className="text-xs text-ink-2">
          Scan with your phone to use its camera
        </p>
      </div>
      {error ? (
        <p className="text-center text-sm text-red-400">{error}</p>
      ) : null}
      <Button className="w-full" onClick={() => void openCamera()}>
        <IconDeviceDesktop size={16} aria-hidden="true" /> Use this
        computer&apos;s camera instead
      </Button>
      {privacy}
      <Button
        variant="ghost"
        className={`w-full transition-[filter,opacity] duration-700 ${
          firstLock > 0 ? "pointer-events-none opacity-40 blur-[3px]" : ""
        }`}
        disabled={firstLock > 0}
        aria-hidden={firstLock > 0}
        tabIndex={firstLock > 0 ? -1 : 0}
        onClick={() => setSkipStage(1)}
      >
        Skip for now
      </Button>
    </div>
  );
}
