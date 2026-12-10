"use client";

import {
  IconDeviceDesktop,
  IconPlus,
  IconShieldLock,
  IconX,
} from "@tabler/icons-react";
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

  return (
    <div className="fixed inset-0 z-[80] flex justify-end">
      <button
        type="button"
        aria-label="Close face setup"
        className="absolute inset-0 bg-black/65"
        onClick={props.onClose}
        tabIndex={-1}
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="face-setup-title"
        className="relative flex h-full w-full max-w-md flex-col border-l border-line bg-surface pb-[env(safe-area-inset-bottom)] text-ink outline-none"
      >
        <header className="flex min-h-14 items-center justify-between px-4">
          <div className="flex items-center gap-1">
            {showBack ? (
              <Button variant="ghost" size="sm" onClick={props.onBack}>
                Back
              </Button>
            ) : null}
            <h2
              id="face-setup-title"
              className="px-2 text-sm font-medium text-ink-2"
            >
              {blur ? "Blur me" : "Includes me"}
            </h2>
          </div>
          <div className="flex gap-1">
            {step === "scans" ? (
              <IconButton label="Scan again" onClick={props.onAdd}>
                <IconPlus size={18} stroke={1.5} />
              </IconButton>
            ) : null}
            <IconButton label="Close face setup" onClick={props.onClose}>
              <IconX size={18} stroke={1.5} />
            </IconButton>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-8 pt-2">
          {error ? (
            <p
              role="alert"
              className="mb-5 rounded-ctl bg-raised p-3 text-sm leading-6 text-red-400"
            >
              {error}
            </p>
          ) : null}

          {step === "loading" ? (
            <div className="flex justify-center py-24">
              <LoadingSpinner size="lg" label="Loading" />
            </div>
          ) : null}

          {step === "intro" ? (
            <section className="flex flex-col items-center pt-8 text-center">
              <FaceIdIcon className="h-32 w-32" />
              <h3 className="mt-8 text-2xl font-semibold tracking-tight">
                {blur ? "Find yourself to blur" : "Find your photos"}
              </h3>
              <p className="mt-3 max-w-xs text-sm leading-6 text-ink-2">
                {blur
                  ? "A quick face scan finds the photos you're in. You review them before anything is sent."
                  : "A quick face scan shows only the photos you're in, so you can skip the rest."}
              </p>
              <Button
                variant="primary"
                className="mt-8 w-full"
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
              <p className="mt-6 flex items-start gap-2 text-left text-xs leading-5 text-ink-3">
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
            <section className="flex flex-col items-center pt-6 text-center">
              <h3 className="text-xl font-semibold tracking-tight">
                Scan with your phone
              </h3>
              <p className="mt-2 max-w-xs text-sm leading-6 text-ink-2">
                Open this code with your phone&apos;s camera. Keep this window
                open.
              </p>
              <div className="mt-6 flex h-56 w-56 items-center justify-center rounded-2xl bg-white p-4">
                {phoneCapture ? (
                  <QRCodeSVG value={phoneCapture.url} size={192} level="M" />
                ) : (
                  <LoadingSpinner size="lg" />
                )}
              </div>
              <p className="mt-4 min-h-5 text-sm text-ink-2" aria-live="polite">
                {phoneCapture?.status === "opened"
                  ? "Phone connected. Follow the prompts there."
                  : phoneCapture?.status === "processing"
                    ? "Checking your face…"
                    : phoneCapture
                      ? "Waiting for your phone"
                      : ""}
              </p>
              <Button className="mt-6 w-full" onClick={props.onCamera}>
                <IconDeviceDesktop size={16} aria-hidden="true" /> Use this
                computer&apos;s camera instead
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
              <h3 className="min-h-14 text-xl font-semibold tracking-tight">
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
                  : "Press start, then follow the prompts. Takes a few seconds."}
              </p>
              <FaceCamera
                videoRef={props.videoRef}
                canvasRef={props.canvasRef}
                ready={props.cameraReady}
                starting={props.cameraStarting}
                progress={props.captureProgress}
                className="my-6 w-72 max-w-full"
              />
              <Button
                variant="primary"
                className="w-full"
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
            <section className="flex min-h-96 flex-col items-center justify-center text-center">
              <FaceIdIcon className="h-28 w-28" />
              <h3 className="mt-8 text-lg font-semibold">
                {props.processingText}
              </h3>
              {percent !== null ? (
                <div className="mt-4 w-56">
                  <div className="h-1.5 overflow-hidden rounded-full bg-raised">
                    <div
                      className="h-full rounded-full bg-ink transition-[width] duration-500"
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                  <p className="mt-2 text-xs tabular-nums text-ink-3">
                    {props.progress?.indexed} of {props.progress?.total} photos
                    checked
                  </p>
                </div>
              ) : null}
              <Button variant="ghost" onClick={props.onClose} className="mt-6">
                Cancel
              </Button>
            </section>
          ) : null}

          {step === "scans" && scan ? (
            <section className="flex flex-col items-center pt-8 text-center">
              <FaceIdIcon className="h-32 w-32" />
              <h3 className="mt-8 text-2xl font-semibold tracking-tight">
                {blur ? "Find photos to blur" : "Show photos with me"}
              </h3>
              <p className="mt-3 max-w-xs text-sm leading-6 text-ink-2">
                Using your face scan from{" "}
                {new Date(scan.createdAt).toLocaleDateString()}
                {scan.highQuality ? " (high quality)" : ""}.
              </p>
              <Button
                variant="primary"
                className="mt-8 w-full"
                onClick={() => props.onSearch(scan.id)}
              >
                {blur ? "Find my photos" : "Show my photos"}
              </Button>
              <Button className="mt-2 w-full" onClick={props.onAdd}>
                Scan again
              </Button>
              <Button
                variant="ghost"
                className="mt-1 w-full"
                onClick={() => props.onDelete(scan.id)}
              >
                Remove this scan
              </Button>
              {blur && props.onManual ? (
                <Button
                  variant="ghost"
                  className="w-full"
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
