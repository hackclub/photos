"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import ConfirmModal from "@/components/ui/confirm-modal";
import {
  captureError,
  captureGuided,
  type FaceTracking,
  type GuideState,
  loadFaceTracker,
  startFaceTracking,
} from "@/features/faces/lib/capture";
import { FaceSetupView } from "./face-setup-view";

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
  "loading" | "intro" | "method" | "phone" | "camera" | "processing" | "scans";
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
  fresh = false,
  onClose,
  onApply,
  onManual,
}: {
  /** Omit to search every album the person can see. */
  eventId?: string;
  open: boolean;
  mode?: "filter" | "blur";
  /** We know they never scanned, so there is nothing to look up first. */
  fresh?: boolean;
  onClose: () => void;
  onApply: (matches: FaceMatch[], scanId: string) => void;
  onManual?: () => void;
}) {
  const [scans, setScans] = useState<Scan[]>([]);
  const [step, setStep] = useState<Step>(fresh ? "intro" : "loading");
  const [capturing, setCapturing] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{
    indexed: number;
    total: number;
    status: string;
  } | null>(null);
  const [autoSuggestions, setAutoSuggestions] = useState(false);
  const [deleteScanId, setDeleteScanId] = useState<string | null>(null);
  const [phoneCapture, setPhoneCapture] = useState<PhoneCapture | null>(null);
  const [creatingPhoneCapture, setCreatingPhoneCapture] = useState(false);
  const [processingText, setProcessingText] = useState("Got it, one sec");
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
    if (!response.ok) throw new Error(body.error || "Couldn't load your scan");
    return {
      scans: body.scans as Scan[],
      autoSuggestions: Boolean(body.autoSuggestionsEnabled),
    };
  }
  const initialize = useEffectEvent(async () => {
    const generation = generationRef.current;
    setError(null);
    setProgress(null);
    if (fresh) {
      setAutoSuggestions(true);
      setStep("intro");
      return;
    }
    setStep("loading");
    try {
      const loaded = await loadScans();
      if (generation !== generationRef.current) return;
      setScans(loaded.scans);
      setAutoSuggestions(loaded.autoSuggestions);
      const usable = loaded.scans.find((scan) => canUseScan(scan, mode));
      // You've done this before: straight to your photos.
      if (usable && mode === "filter") await search(usable.id);
      else setStep(usable ? "scans" : "intro");
    } catch (failure) {
      if (generation !== generationRef.current) return;
      setError(
        failure instanceof Error ? failure.message : "Couldn't load your scan",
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
    setError("The camera won't start.");
  });
  // The dialog stays mounted, so attach a late camera stream after the preview mounts.
  useEffect(() => {
    if (!cameraReady || !videoRef.current || !streamRef.current) return;
    videoRef.current.srcObject = streamRef.current;
    void videoRef.current.play().catch(() => {
      handlePlayError();
    });
  }, [cameraReady]);

  // The drawing on the preview; the scan reads the same tracking. It starts by
  // itself: you've already said yes twice, to us and to the browser.
  const begin = useEffectEvent(() => void createScan());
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

  async function startCamera() {
    void loadFaceTracker();
    setError(null);
    setCameraStarting(true);
    const generation = ++cameraGenerationRef.current;
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraStarting(false);
      setError("This browser can't use the camera. Try your phone.");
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
          ? "Your browser is blocking the camera. Allow it in the settings, then try again."
          : "The camera won't start.",
      );
    } finally {
      if (generation === cameraGenerationRef.current) setCameraStarting(false);
    }
  }
  function beginSetup() {
    setError(null);
    setStep("intro");
  }
  /** Phones go straight to their own camera; computers show a QR code first. */
  function chooseMethod() {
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
    setError(null);
    try {
      const frames = await captureGuided(
        videoRef.current,
        setGuide,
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
      setProcessingText("Got it, one sec");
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
        failure instanceof Error ? failure.message : "That scan didn't work.",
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
    setProcessingText("Looking for you");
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
          throw new Error(body.error || "Couldn't look through the photos");
        const ids: string[] = body.ids ?? [];
        if (ids.length === 0)
          throw new Error(
            "Couldn't find you in any photos yet. More get added all the time, so try again later.",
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
            : "Couldn't look through the photos",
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
          throw new Error(body.error || "Couldn't look through the photos");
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
            : "Couldn't look through the photos",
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
      if (!response.ok) throw new Error(body.error || "Couldn't make a code");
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
            throw new Error(
              status.error || "That code ran out. Make a new one.",
            );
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
            setError(status.error || "That didn't work. Try a new code.");
            return;
          }
        } catch (failure) {
          if (generation !== phoneGenerationRef.current) return;
          setError(
            failure instanceof Error
              ? failure.message
              : "Lost your phone. Try again.",
          );
          return;
        }
        phonePollRef.current = window.setTimeout(() => void poll(), 1000);
      };
      phonePollRef.current = window.setTimeout(() => void poll(), 900);
    } catch (failure) {
      if (generation === phoneGenerationRef.current)
        setError(
          failure instanceof Error ? failure.message : "Couldn't make a code",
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
      if (!response.ok) throw new Error(body?.error || "Couldn't delete it");
      const loaded = await loadScans();
      setScans(loaded.scans);
      if (!loaded.scans.some((scan) => canUseScan(scan, mode)))
        setStep("intro");
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Couldn't delete it",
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
        fresh={fresh}
        error={error}
        scans={usableScans}
        videoRef={videoRef}
        canvasRef={canvasRef}
        guide={guide}
        cameraReady={cameraReady}
        cameraStarting={cameraStarting}
        capturing={capturing}
        phoneCapture={phoneCapture}
        creatingPhoneCapture={creatingPhoneCapture}
        processingText={processingText}
        progress={progress}
        onClose={onClose}
        onContinue={chooseMethod}
        onAdd={beginSetup}
        onBack={back}
        onCamera={() => {
          setStep("camera");
          void startCamera();
        }}
        onPhone={() => void createPhoneCapture()}
        onSearch={(id) => void search(id)}
        onDelete={setDeleteScanId}
        onManual={onManual}
      />
      <ConfirmModal
        isOpen={Boolean(deleteScanId)}
        onClose={() => setDeleteScanId(null)}
        onConfirm={deleteScan}
        title="Delete your scan?"
        message="We won't be able to find you in photos until you scan again."
        confirmText="Delete it"
        cancelText="Keep it"
        danger
        timerSeconds={0}
      />
    </>
  );
}
