"use client";

import { IconDeviceDesktop, IconShieldLock, IconX } from "@tabler/icons-react";
import { QRCodeSVG } from "qrcode.react";
import { type RefObject, useEffect, useRef } from "react";
import { Button, IconButton } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import type { GuideState } from "./capture";
import { FaceCamera } from "./FaceCamera";
import { FaceIdIcon } from "./FaceIdIcon";
import type { PhoneCapture, Scan, Step } from "./IncludesMeDrawer";

const PRIVACY =
  "We don't keep the image from your scan and never use it to train AI. Only a private face template is stored, so we can find you.";

export function FaceSetupView(props: {
  open: boolean;
  step: Step;
  mode: "filter" | "blur";
  error: string | null;
  scans: Scan[];
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  guide: GuideState | null;
  cameraReady: boolean;
  cameraStarting: boolean;
  capturing: boolean;
  captureProgress: number;
  consent: boolean;
  autoSuggestions: boolean;
  phoneCapture: PhoneCapture | null;
  creatingPhoneCapture: boolean;
  processingText: string;
  progress: { indexed: number; total: number; status: string } | null;
  onConsent: (value: boolean) => void;
  onAutoSuggestions: (value: boolean) => void;
  onClose: () => void;
  onContinue: () => void;
  onAdd: () => void;
  onBack: () => void;
  onCamera: () => void;
  onCapture: () => void;
  onPhone: () => void;
  onSearch: (id: string) => void;
  onDelete: (id: string) => void;
  onManual?: () => void;
}) {
  const { open, step, mode, error, scans, phoneCapture, guide } = props;
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(props.onClose);
  closeRef.current = props.onClose;
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    dialog?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
      }
      if (event.key !== "Tab" || !dialog) return;
      const nodes = [
        ...dialog.querySelectorAll<HTMLElement>(
          "button:not(:disabled), input:not(:disabled), a[href], [tabindex='0']",
        ),
      ];
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (
        event.shiftKey &&
        (document.activeElement === first || document.activeElement === dialog)
      ) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", keydown);
    return () => {
      document.removeEventListener("keydown", keydown);
      previous?.focus();
    };
  }, [open]);
  if (!open) return null;

  const blur = mode === "blur";
  const scan = scans[0];
  const percent =
    props.progress && props.progress.total > 0
      ? Math.min(
          100,
          Math.round((props.progress.indexed / props.progress.total) * 100),
        )
      : null;
  const showBack = step === "phone" || step === "camera";
  const bigButton = "h-12 w-full rounded-xl text-[15px]";

  return (
    <div className="fixed inset-0 z-[80] flex justify-end">
      <button
        type="button"
        aria-label="Close face setup"
        className="absolute inset-0 bg-black/70 backdrop-blur-[2px]"
        onClick={props.onClose}
        tabIndex={-1}
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="face-setup-title"
        className="relative flex h-full w-full max-w-[28rem] flex-col overflow-hidden border-l border-line bg-surface pb-[env(safe-area-inset-bottom)] text-ink shadow-2xl outline-none"
      >
        {/* soft glow behind the hero */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-[radial-gradient(60%_70%_at_50%_0%,rgba(255,255,255,0.10),transparent_70%)]"
        />
        <header className="relative flex min-h-14 items-center justify-between px-4">
          <div className="flex items-center gap-1">
            {showBack ? (
              <Button variant="ghost" size="sm" onClick={props.onBack}>
                Back
              </Button>
            ) : null}
            <h2
              id="face-setup-title"
              className="rounded-full border border-line bg-canvas/60 px-3 py-1 text-xs font-medium text-ink-2"
            >
              {blur ? "Blur me" : "Includes me"}
            </h2>
          </div>
          <IconButton label="Close face setup" onClick={props.onClose}>
            <IconX size={18} stroke={1.5} />
          </IconButton>
        </header>

        <div className="relative min-h-0 flex-1 overflow-y-auto px-7 pb-8 pt-2">
          {error ? (
            <p
              role="alert"
              className="mb-5 rounded-xl border border-line bg-raised p-3 text-sm leading-6 text-red-400"
            >
              {error}
            </p>
          ) : null}

          {step === "loading" ? (
            <div className="flex justify-center py-32">
              <LoadingSpinner size="lg" label="Loading" />
            </div>
          ) : null}

          {step === "intro" ? (
            <section className="flex flex-col items-center pt-10 text-center">
              <FaceIdIcon className="h-36 w-36" />
              <h3 className="mt-10 text-[26px] font-semibold leading-tight tracking-tight">
                {blur ? "Find yourself to blur" : "See only photos of you"}
              </h3>
              <p className="mt-3 max-w-[18rem] text-[15px] leading-6 text-ink-2">
                {blur
                  ? "A quick face scan finds the photos you're in. You review each one before anything is sent."
                  : "A quick face scan hides everything else, so you can scroll straight through your own photos."}
              </p>
              <Button
                variant="primary"
                className={`mt-9 ${bigButton}`}
                onClick={props.onContinue}
              >
                Scan my face
              </Button>
              {blur && props.onManual ? (
                <Button
                  variant="ghost"
                  className="mt-2 w-full"
                  onClick={props.onManual}
                >
                  Choose photos without a scan
                </Button>
              ) : null}
              <p className="mt-8 flex items-start gap-2 text-left text-xs leading-5 text-ink-3">
                <IconShieldLock
                  size={14}
                  className="mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                <span>{PRIVACY}</span>
              </p>
            </section>
          ) : null}

          {step === "phone" ? (
            <section className="flex flex-col items-center pt-8 text-center">
              <h3 className="text-[22px] font-semibold tracking-tight">
                Scan with your phone
              </h3>
              <p className="mt-2 max-w-[18rem] text-sm leading-6 text-ink-2">
                Point your phone&apos;s camera at this code. Keep this window
                open.
              </p>
              <div className="relative mt-8 flex h-64 w-64 items-center justify-center">
                {[
                  "left-0 top-0 rounded-tl-3xl border-l-[5px] border-t-[5px]",
                  "right-0 top-0 rounded-tr-3xl border-r-[5px] border-t-[5px]",
                  "bottom-0 left-0 rounded-bl-3xl border-b-[5px] border-l-[5px]",
                  "bottom-0 right-0 rounded-br-3xl border-b-[5px] border-r-[5px]",
                ].map((corner) => (
                  <span
                    key={corner}
                    aria-hidden="true"
                    className={`absolute h-9 w-9 border-ink ${corner}`}
                  />
                ))}
                <div className="flex h-52 w-52 items-center justify-center rounded-2xl bg-white p-3">
                  {phoneCapture ? (
                    <QRCodeSVG value={phoneCapture.url} size={176} level="M" />
                  ) : (
                    <LoadingSpinner size="lg" />
                  )}
                </div>
              </div>
              <p
                className="mt-6 inline-flex min-h-8 items-center gap-2 rounded-full border border-line bg-canvas/60 px-4 text-xs text-ink-2"
                aria-live="polite"
              >
                <span
                  aria-hidden="true"
                  className={`size-1.5 rounded-full ${phoneCapture?.status === "opened" || phoneCapture?.status === "processing" ? "bg-emerald-400" : "animate-pulse bg-ink-3"}`}
                />
                {phoneCapture?.status === "opened"
                  ? "Phone connected, follow the prompts there"
                  : phoneCapture?.status === "processing"
                    ? "Checking your face…"
                    : "Waiting for your phone"}
              </p>
              <Button className={`mt-8 ${bigButton}`} onClick={props.onCamera}>
                <IconDeviceDesktop size={17} aria-hidden="true" /> Use this
                computer&apos;s camera
              </Button>
              {!props.creatingPhoneCapture && (!phoneCapture || error) ? (
                <Button
                  variant="ghost"
                  className="mt-2 w-full"
                  onClick={props.onPhone}
                >
                  Make a new QR code
                </Button>
              ) : null}
            </section>
          ) : null}

          {step === "camera" ? (
            <section className="flex flex-col items-center pt-4 text-center">
              <h3 className="min-h-16 max-w-[18rem] text-[22px] font-semibold leading-snug tracking-tight">
                {props.capturing && guide
                  ? guide.message
                  : "Ready when you are"}
              </h3>
              <p className="min-h-5 text-sm text-ink-2" aria-live="polite">
                {props.capturing && guide
                  ? (guide.hint ??
                    (guide.countdown
                      ? `Starting in ${guide.countdown}…`
                      : "Keep your face in the circle"))
                  : "Press start, then follow the prompts."}
              </p>
              <FaceCamera
                videoRef={props.videoRef}
                canvasRef={props.canvasRef}
                ready={props.cameraReady}
                starting={props.cameraStarting}
                progress={props.captureProgress}
                className="my-7 w-72 max-w-full"
              />
              <Button
                variant="primary"
                className={bigButton}
                disabled={props.capturing || props.cameraStarting}
                onClick={props.cameraReady ? props.onCapture : props.onCamera}
              >
                {props.capturing ? (
                  <LoadingSpinner size="sm" label="Capturing…" />
                ) : props.cameraStarting ? (
                  <LoadingSpinner size="sm" label="Opening camera…" />
                ) : props.cameraReady ? (
                  "Start scan"
                ) : (
                  "Turn on camera"
                )}
              </Button>
            </section>
          ) : null}

          {step === "processing" ? (
            <section className="flex min-h-[26rem] flex-col items-center justify-center text-center">
              <div className="relative flex h-44 w-44 items-center justify-center">
                <svg
                  viewBox="0 0 100 100"
                  className="absolute inset-0 -rotate-90"
                  aria-hidden="true"
                >
                  <circle
                    cx="50"
                    cy="50"
                    r="47"
                    fill="none"
                    strokeWidth="2"
                    className="stroke-line"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r="47"
                    fill="none"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    className={`stroke-ink transition-[stroke-dashoffset] duration-500 ${percent === null ? "origin-center animate-spin" : ""}`}
                    strokeDasharray={2 * Math.PI * 47}
                    strokeDashoffset={
                      2 *
                      Math.PI *
                      47 *
                      (1 - (percent === null ? 0.25 : percent / 100))
                    }
                  />
                </svg>
                <FaceIdIcon className="h-24 w-24" />
              </div>
              <h3 className="mt-8 text-xl font-semibold tracking-tight">
                {props.processingText}
              </h3>
              <p className="mt-2 min-h-5 text-sm tabular-nums text-ink-2">
                {props.progress
                  ? `${props.progress.indexed} of ${props.progress.total} photos checked`
                  : "This only takes a moment"}
              </p>
              <Button variant="ghost" onClick={props.onClose} className="mt-6">
                Cancel
              </Button>
            </section>
          ) : null}

          {step === "scans" && scan ? (
            <section className="flex flex-col items-center pt-8 text-center">
              <FaceIdIcon className="h-32 w-32" />
              <h3 className="mt-9 text-[26px] font-semibold leading-tight tracking-tight">
                {blur ? "Find photos to blur" : "Show photos with me"}
              </h3>
              <div className="mt-6 flex w-full items-center gap-3 rounded-2xl border border-line bg-canvas/60 p-3 text-left">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-raised">
                  <IconShieldLock size={18} stroke={1.6} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">
                    Your face scan
                  </span>
                  <span className="block text-xs text-ink-3">
                    {new Date(scan.createdAt).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                    {scan.highQuality ? " · High quality" : ""}
                  </span>
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => props.onDelete(scan.id)}
                >
                  Remove
                </Button>
              </div>
              <Button
                variant="primary"
                className={`mt-6 ${bigButton}`}
                onClick={() => props.onSearch(scan.id)}
              >
                {blur ? "Find my photos" : "Show my photos"}
              </Button>
              <Button className={`mt-2 ${bigButton}`} onClick={props.onAdd}>
                Scan again
              </Button>
              {blur && props.onManual ? (
                <Button
                  variant="ghost"
                  className="mt-2 w-full"
                  onClick={props.onManual}
                >
                  Choose photos without a scan
                </Button>
              ) : null}
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}
