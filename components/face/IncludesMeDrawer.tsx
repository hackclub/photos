"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import ConfirmModal from "@/components/ui/ConfirmModal";
import {
  captureError,
  captureGuided,
  type FaceTracking,
  type GuideState,
  loadFaceTracker,
  startFaceTracking,
} from "./capture";
import { FaceSetupView } from "./FaceSetupView";

export type Scan = {
  id: string;
  isActive: boolean;
  highQuality: boolean;
  createdAt: string;
};
export type FaceMatch = {
  detectionId: string;
  mediaId: string;
  similarity: number;
  region: { x: number; y: number; width: number; height: number };
};
export type PhoneCapture = {
  token: string;
  url: string;
  status: "created" | "opened" | "processing" | "completed" | "failed";
  scanId?: string;
  error?: string;
};
export type Step =
  | "loading"
  | "intro"
  | "method"
  | "phone"
  | "camera"
  | "processing"
  | "scans";
const MAX_BLUR_SCAN_AGE = 30 * 24 * 60 * 60 * 1000;
function canUseScan(scan: Scan, mode: "filter" | "blur") {
  return (
    mode === "filter" ||
    (scan.highQuality &&
      Number.isFinite(new Date(scan.createdAt).getTime()) &&
      Date.now() - new Date(scan.createdAt).getTime() <= MAX_BLUR_SCAN_AGE)
  );
}

type ApiBody = {
  error?: string;
  reason?: string;
  scan?: Scan;
  scans?: Scan[];
  autoSuggestionsEnabled?: boolean;
  scanId: string;
  ids?: string[];
  matches: FaceMatch[];
  progress: { indexed: number; total: number; status: string };
  token: string;
  url: string;
  status: PhoneCapture["status"];
};

/** Reads a JSON body without throwing when the server sent something else. */
async function readJson(response: Response) {
  return (await response.json().catch(() => ({}))) as ApiBody;
}

export default function IncludesMeDrawer({
  eventId,
  open,
  mode = "filter",
  onClose,
  onApply,
  onManual,
}: {
  /** Omit to search every album the person can see. */
  eventId?: string;
  open: boolean;
  mode?: "filter" | "blur";
  onClose: () => void;
  onApply: (matches: FaceMatch[], scanId: string) => void;
  onManual?: () => void;
}) {
  const [scans, setScans] = useState<Scan[]>([]);
  const [step, setStep] = useState<Step>("loading");
  const [capturing, setCapturing] = useState(false);
  const [captureProgress, setCaptureProgress] = useState(0);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{
    indexed: number;
    total: number;
    status: string;
  } | null>(null);
  const [autoSuggestions, setAutoSuggestions] = useState(false);
  const [consent, setConsent] = useState(false);
  const [deleteScanId, setDeleteScanId] = useState<string | null>(null);
  const [phoneCapture, setPhoneCapture] = useState<PhoneCapture | null>(null);
  const [creatingPhoneCapture, setCreatingPhoneCapture] = useState(false);
  const [processingText, setProcessingText] = useState("Checking your face");
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const trackingRef = useRef<FaceTracking | null>(null);
  const [guide, setGuide] = useState<GuideState | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const pollRef = useRef<number | null>(null);
  const phonePollRef = useRef<number | null>(null);
  const generationRef = useRef(0);
  const cameraGenerationRef = useRef(0);
  const phoneGenerationRef = useRef(0);
  const phoneRef = useRef<PhoneCapture | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const usableScans = scans.filter((scan) => canUseScan(scan, mode));

  function stopCamera() {
    cameraGenerationRef.current++;
    streamRef.current?.getTracks().forEach((track) => {
      track.stop();
    });
    streamRef.current = null;
    setCameraReady(false);
    setCameraStarting(false);
  }
  function stopPhone() {
    phoneGenerationRef.current++;
    if (phonePollRef.current) window.clearTimeout(phonePollRef.current);
    const capture = phoneRef.current;
    phoneRef.current = null;
    setPhoneCapture(null);
    if (capture && capture.status !== "completed") {
      void fetch(`/api/face/capture-sessions/${capture.token}`, {
        method: "DELETE",
        keepalive: true,
      }).catch(() => {});
    }
  }
  function stopSearch() {
    abortRef.current?.abort();
    socketRef.current?.close();
    if (pollRef.current) window.clearTimeout(pollRef.current);
  }
  function cleanup() {
    generationRef.current++;
    stopCamera();
    stopPhone();
    stopSearch();
  }
  async function loadScans() {
    const response = await fetch("/api/face/scans", { cache: "no-store" });
    const body = await readJson(response);
    if (!response.ok)
      throw new Error(body.error || "Could not load saved scans");
    return {
      scans: body.scans as Scan[],
      autoSuggestions: Boolean(body.autoSuggestionsEnabled),
    };
  }
  const initialize = useEffectEvent(async () => {
    const generation = generationRef.current;
    setStep("loading");
    setError(null);
    setProgress(null);
    setConsent(false);
    try {
      const loaded = await loadScans();
      if (generation !== generationRef.current) return;
      setScans(loaded.scans);
      setAutoSuggestions(loaded.autoSuggestions);
      setStep(
        loaded.scans.some((scan) => canUseScan(scan, mode)) ? "scans" : "intro",
      );
    } catch (failure) {
      if (generation !== generationRef.current) return;
      setError(
        failure instanceof Error
          ? failure.message
          : "Could not load saved scans",
      );
      setStep("intro");
    }
  });
  const cleanupEvent = useEffectEvent(cleanup);
  useEffect(() => {
    if (!open) return;
    void initialize();
    return cleanupEvent;
  }, [open]);
  const handlePlayError = useEffectEvent(() => {
    stopCamera();
    setError("The camera could not start. Try again.");
  });
  // The dialog stays mounted, so attach a late camera stream after the preview mounts.
  useEffect(() => {
    if (!cameraReady || !videoRef.current || !streamRef.current) return;
    videoRef.current.srcObject = streamRef.current;
    void videoRef.current.play().catch(() => {
      handlePlayError();
    });
  }, [cameraReady]);

  // Live face mesh on the preview; the capture reads the same tracking.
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

  async function startCamera() {
    void loadFaceTracker();
    setError(null);
    setCameraStarting(true);
    const generation = ++cameraGenerationRef.current;
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraStarting(false);
      setError("This browser cannot use the camera. Try your phone instead.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: "user",
          width: { ideal: 1280 },
          height: { ideal: 960 },
        },
      });
      if (generation !== cameraGenerationRef.current) {
        stream.getTracks().forEach((track) => {
          track.stop();
        });
        return;
      }
      streamRef.current = stream;
      setCameraReady(true);
    } catch (failure) {
      if (generation !== cameraGenerationRef.current) return;
      setError(
        failure instanceof DOMException && failure.name === "NotAllowedError"
          ? "Camera access is blocked. Allow it in your browser settings, then try again."
          : "The camera could not start.",
      );
    } finally {
      if (generation === cameraGenerationRef.current) setCameraStarting(false);
    }
  }
  function beginSetup() {
    setConsent(true);
    setAutoSuggestions(true);
    setError(null);
    setStep("intro");
  }
  /** Phones go straight to their own camera; computers show a QR code first. */
  function chooseMethod() {
    setConsent(true);
    setError(null);
    if (window.matchMedia("(min-width: 768px)").matches)
      void createPhoneCapture();
    else {
      setStep("camera");
      void startCamera();
    }
  }
  async function createScan() {
    if (!streamRef.current || capturing) return;
    const generation = generationRef.current;
    const cameraGeneration = cameraGenerationRef.current;
    setCapturing(true);
    setCaptureProgress(0);
    setError(null);
    try {
      const frames = await captureGuided(
        videoRef.current,
        (state) => {
          setGuide(state);
          setCaptureProgress(state.progress);
        },
        () =>
          generation !== generationRef.current ||
          cameraGeneration !== cameraGenerationRef.current,
        trackingRef.current,
      );
      if (frames.length === 0) return;
      if (
        generation !== generationRef.current ||
        cameraGeneration !== cameraGenerationRef.current
      )
        return;
      setStep("processing");
      setProcessingText("Checking your face");
      stopCamera();
      const form = new FormData();
      if (eventId) form.set("eventId", eventId);
      form.set("highQuality", String(mode === "blur"));
      form.set("autoSuggestions", String(autoSuggestions));
      frames.forEach((frame, index) => {
        form.append("frames", frame, `capture-${index}.jpg`);
      });
      const response = await fetch("/api/face/scans", {
        method: "POST",
        body: form,
      });
      const body = await readJson(response);
      if (generation !== generationRef.current) return;
      if (!response.ok || !body.scan)
        throw new Error(captureError(body.reason, body.error));
      const loaded = await loadScans();
      if (generation !== generationRef.current) return;
      setScans(loaded.scans);
      await search(body.scan.id);
    } catch (failure) {
      if (generation !== generationRef.current) return;
      setError(
        failure instanceof Error ? failure.message : "Could not use that scan.",
      );
      setStep("camera");
    } finally {
      setCapturing(false);
      setGuide(null);
    }
  }
  async function search(scanId: string) {
    stopSearch();
    const controller = new AbortController();
    abortRef.current = controller;
    setStep("processing");
    setProcessingText("Looking through photos");
    setError(null);
    setProgress(null);
    if (!eventId) {
      // Global search: one request across every album, no progress to poll.
      try {
        const response = await fetch("/api/face/discover", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ scanId, full: true }),
          signal: controller.signal,
        });
        const body = await readJson(response);
        if (controller.signal.aborted) return;
        if (!response.ok)
          throw new Error(body.error || "Could not search photos");
        const ids: string[] = body.ids ?? [];
        if (ids.length === 0)
          throw new Error(
            "We couldn't find any photos of you yet. Try again after more photos are added.",
          );
        onClose();
        onApply(
          ids.map((mediaId) => ({
            detectionId: mediaId,
            mediaId,
            similarity: 1,
            region: { x: 0, y: 0, width: 0, height: 0 },
          })),
          scanId,
        );
      } catch (failure) {
        if (controller.signal.aborted) return;
        setError(
          failure instanceof Error
            ? failure.message
            : "Could not search photos",
        );
        setStep("scans");
      }
      return;
    }
    let finished = false;
    let running = false;
    let hasStarted = false;
    const check = async () => {
      if (controller.signal.aborted || finished || running) return;
      running = true;
      try {
        const response = await fetch("/api/face/search", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ eventId, scanId, mode, poll: hasStarted }),
          signal: controller.signal,
        });
        const body = await readJson(response);
        if (controller.signal.aborted) return;
        if (!response.ok || !body.progress)
          throw new Error(body.error || "Could not search photos");
        hasStarted = true;
        setProgress(body.progress);
        if (body.progress.indexed >= body.progress.total) {
          finished = true;
          stopSearch();
          // Close first: the Blur me caller advances to review in onApply.
          onClose();
          onApply(body.matches, body.scanId);
          return;
        }
        pollRef.current = window.setTimeout(() => void check(), 2500);
      } catch (failure) {
        if (controller.signal.aborted) return;
        finished = true;
        stopSearch();
        setError(
          failure instanceof Error
            ? failure.message
            : "Could not search photos",
        );
        setStep("scans");
      } finally {
        running = false;
      }
    };
    // Websocket messages accelerate updates; HTTP polling remains the source of truth.
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    try {
      const socket = new WebSocket(
        `${protocol}//${window.location.host}/api/face/search/${scanId}/ws?eventId=${encodeURIComponent(eventId)}`,
      );
      socketRef.current = socket;
      socket.onmessage = () => {
        if (pollRef.current) window.clearTimeout(pollRef.current);
        void check();
      };
      socket.onerror = () => {}; // Polling continues when websocket transport is unavailable.
    } catch {
      /* HTTP fallback below */
    }
    await check();
  }
  async function createPhoneCapture() {
    if (creatingPhoneCapture) return;
    stopPhone();
    const generation = phoneGenerationRef.current;
    setStep("phone");
    setCreatingPhoneCapture(true);
    setError(null);
    try {
      const response = await fetch("/api/face/capture-sessions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ eventId, mode, autoSuggestions }),
      });
      const body = await readJson(response);
      if (!response.ok) throw new Error(body.error || "Could not make QR code");
      if (generation !== phoneGenerationRef.current) {
        void fetch(`/api/face/capture-sessions/${body.token}`, {
          method: "DELETE",
          keepalive: true,
        }).catch(() => {});
        return;
      }
      phoneRef.current = { ...body, status: "created" };
      setPhoneCapture(phoneRef.current);
      const poll = async () => {
        try {
          const result = await fetch(
            `/api/face/capture-sessions/${body.token}`,
            { cache: "no-store" },
          );
          const status = await readJson(result);
          if (generation !== phoneGenerationRef.current) return;
          if (!result.ok)
            throw new Error(status.error || "QR code expired. Make a new one.");
          phoneRef.current = { ...phoneRef.current, ...status };
          setPhoneCapture(phoneRef.current);
          if (status.status === "completed" && status.scanId) {
            const loaded = await loadScans();
            if (generation !== phoneGenerationRef.current) return;
            setScans(loaded.scans);
            await search(status.scanId);
            return;
          }
          if (status.status === "failed") {
            setError(status.error || "Make a new QR code and try again.");
            return;
          }
        } catch (failure) {
          if (generation !== phoneGenerationRef.current) return;
          setError(
            failure instanceof Error
              ? failure.message
              : "Phone disconnected. Try again.",
          );
          return;
        }
        phonePollRef.current = window.setTimeout(() => void poll(), 1000);
      };
      phonePollRef.current = window.setTimeout(() => void poll(), 900);
    } catch (failure) {
      if (generation === phoneGenerationRef.current)
        setError(
          failure instanceof Error ? failure.message : "Could not make QR code",
        );
    } finally {
      setCreatingPhoneCapture(false);
    }
  }
  async function deleteScan() {
    if (!deleteScanId) return;
    try {
      const response = await fetch(`/api/face/scans/${deleteScanId}`, {
        method: "DELETE",
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || "Could not remove scan");
      const loaded = await loadScans();
      setScans(loaded.scans);
      if (!loaded.scans.some((scan) => canUseScan(scan, mode)))
        setStep("intro");
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Could not remove scan",
      );
    } finally {
      setDeleteScanId(null);
    }
  }
  function back() {
    stopCamera();
    stopPhone();
    stopSearch();
    setError(null);
    setStep(
      step === "camera" && phoneCapture
        ? "phone"
        : step === "phone" || step === "camera"
          ? "intro"
          : usableScans.length
            ? "scans"
            : "intro",
    );
  }
  return (
    <>
      <FaceSetupView
        open={open}
        step={step}
        mode={mode}
        error={error}
        scans={usableScans}
        videoRef={videoRef}
        canvasRef={canvasRef}
        guide={guide}
        cameraReady={cameraReady}
        cameraStarting={cameraStarting}
        capturing={capturing}
        captureProgress={captureProgress}
        consent={consent}
        autoSuggestions={autoSuggestions}
        phoneCapture={phoneCapture}
        creatingPhoneCapture={creatingPhoneCapture}
        processingText={processingText}
        progress={progress}
        onConsent={setConsent}
        onAutoSuggestions={setAutoSuggestions}
        onClose={onClose}
        onContinue={chooseMethod}
        onAdd={beginSetup}
        onBack={back}
        onCamera={() => {
          setStep("camera");
          void startCamera();
        }}
        onCapture={() => void createScan()}
        onPhone={() => void createPhoneCapture()}
        onSearch={(id) => void search(id)}
        onDelete={setDeleteScanId}
        onManual={onManual}
      />
      <ConfirmModal
        isOpen={Boolean(deleteScanId)}
        onClose={() => setDeleteScanId(null)}
        onConfirm={deleteScan}
        title="Remove saved scan"
        message="Remove this saved face scan? You can add it again later."
        confirmText="Remove"
        cancelText="Cancel"
        danger
      />
    </>
  );
}
