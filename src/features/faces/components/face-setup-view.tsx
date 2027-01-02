"use client";

import { IconArrowLeft, IconX } from "@tabler/icons-react";
import { QRCodeSVG } from "qrcode.react";
import { type RefObject, useEffect, useRef } from "react";
import { Button, IconButton } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/loading-spinner";
import { cn } from "@/lib/cn";
import type { GuideState } from "@/features/faces/lib/capture";
import { Doodle } from "./doodle";
import { FaceCamera } from "./face-camera";
import type { PhoneCapture, Scan, Step } from "./includes-me-drawer";
import { Riffle } from "./riffle";

/** What happens to a scan. Every place that takes one says this. */
export const FACE_PRIVACY =
  "We don't keep the pictures and never train AI on them. We save a face template, which is numbers and not a photo, so we can recognise you. You can delete it whenever you like.";

export function FaceSetupView(props: {
  open: boolean;
  step: Step;
  mode: "filter" | "blur";
  /** The face flies in by itself, so the dialog stays where it is. */
  fresh?: boolean;
  error: string | null;
  scans: Scan[];
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  guide: GuideState | null;
  cameraReady: boolean;
  cameraStarting: boolean;
  capturing: boolean;
  phoneCapture: PhoneCapture | null;
  creatingPhoneCapture: boolean;
  processingText: string;
  progress: { indexed: number; total: number; status: string } | null;
  onClose: () => void;
  onContinue: () => void;
  onAdd: () => void;
  onBack: () => void;
  onCamera: () => void;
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
  const back = step === "phone" || step === "camera";
  const manual =
    blur && props.onManual ? (
      <Button variant="ghost" onClick={props.onManual}>
        Pick them myself
      </Button>
    ) : null;

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-6">
      <button
        type="button"
        aria-label="Close"
        className="scrim absolute inset-0 bg-black/75"
        onClick={props.onClose}
        tabIndex={-1}
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={blur ? "Blur me" : "Photos of you"}
        className={cn(
          props.fresh ? "scrim" : "sheet",
          "relative flex max-h-[94dvh] w-full max-w-[26rem] flex-col overflow-hidden rounded-t-[28px] bg-surface pb-(--safe-bottom) text-ink shadow-2xl outline-none sm:rounded-[28px]",
        )}
      >
        <div className="absolute inset-x-3 top-3 z-10 flex justify-between">
          {back ? (
            <IconButton label="Back" onClick={props.onBack}>
              <IconArrowLeft size={20} stroke={2.5} />
            </IconButton>
          ) : (
            <span />
          )}
          <IconButton label="Close" onClick={props.onClose}>
            <IconX size={20} stroke={2.5} />
          </IconButton>
        </div>

        <div className="overflow-y-auto overscroll-contain px-6 pb-6 pt-14">
          {error ? (
            <p role="alert" className="mb-4 text-center text-sm text-danger">
              {error}
            </p>
          ) : null}

          {step === "loading" ? (
            <div className="flex min-h-64 items-center justify-center">
              <LoadingSpinner size="lg" />
            </div>
          ) : null}

          {step === "intro" ? (
            <section
              key="intro"
              className={cn(
                !props.fresh && "face-step",
                "flex flex-col items-center text-center",
              )}
            >
              <div data-face-spot>
                <Doodle
                  className="size-36"
                  mood={error ? "oops" : props.fresh ? "happy" : "hi"}
                />
              </div>
              <h2 className="lettering mt-5 text-3xl leading-tight">
                {blur ? "Which ones are you in?" : "Find photos of you"}
              </h2>
              <p className="mt-2 max-w-72 text-[15px] text-ink-2">
                {blur
                  ? "Show us your face and we'll look. You check them all before anything gets sent."
                  : "Show us your face and we'll find the photos you're in, and new ones as they come."}
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
                <Button variant="primary" size="lg" onClick={props.onContinue}>
                  Scan my face
                </Button>
                {manual}
              </div>
              <p className="mt-6 text-pretty text-[13px] text-ink-3">
                {FACE_PRIVACY}
              </p>
            </section>
          ) : null}

          {step === "phone" ? (
            <section
              key="phone"
              className="face-step flex flex-col items-center text-center"
            >
              <h2 className="lettering text-3xl leading-tight">
                Grab your phone
              </h2>
              <p className="mt-1 text-[15px] text-ink-2" aria-live="polite">
                {phoneCapture?.status === "opened"
                  ? "Got it. Carry on over there."
                  : phoneCapture?.status === "processing"
                    ? "Nearly done"
                    : "Point its camera at this"}
              </p>
              {error && !phoneCapture ? (
                <Doodle className="my-7 size-36" mood="oops" />
              ) : (
                <QrPrint
                  url={phoneCapture?.url}
                  connected={
                    phoneCapture?.status === "opened" ||
                    phoneCapture?.status === "processing"
                  }
                />
              )}
              {!props.creatingPhoneCapture && (!phoneCapture || error) ? (
                <Button className="mb-2" onClick={props.onPhone}>
                  New code
                </Button>
              ) : null}
              <Button variant="ghost" onClick={props.onCamera}>
                Use this computer's camera
              </Button>
            </section>
          ) : null}

          {step === "camera" ? (
            <section
              key="camera"
              className="face-step -mt-2 flex flex-col items-center"
            >
              <FaceCamera
                videoRef={props.videoRef}
                canvasRef={props.canvasRef}
                ready={props.cameraReady}
                starting={props.cameraStarting}
                guide={guide}
                className="w-[min(17rem,46dvh)]"
              />
              <div className="flex items-end not-empty:mt-6">
                {props.cameraReady ||
                props.cameraStarting ||
                props.capturing ? null : (
                  <Button variant="primary" onClick={props.onCamera}>
                    {error ? "Try again" : "Turn on the camera"}
                  </Button>
                )}
              </div>
            </section>
          ) : null}

          {step === "processing" ? (
            <section key="processing" className="face-step">
              <Riffle
                title={props.processingText}
                note={
                  props.progress && props.progress.total > 0
                    ? `${props.progress.indexed} of ${props.progress.total}`
                    : undefined
                }
              />
            </section>
          ) : null}

          {step === "scans" && scan ? (
            <section
              key="scans"
              className="face-step flex flex-col items-center text-center"
            >
              <Doodle className="size-36" mood={error ? "oops" : "hi"} />
              <h2 className="lettering mt-5 text-3xl leading-tight">
                {error ? "Hmm" : "Hey, it's you"}
              </h2>
              <p className="mt-2 text-[15px] text-ink-2">
                You scanned your face on{" "}
                {new Date(scan.createdAt).toLocaleDateString("en-US", {
                  month: "long",
                  day: "numeric",
                })}
                .
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
                <Button
                  variant="primary"
                  size="lg"
                  onClick={() => props.onSearch(scan.id)}
                >
                  {error ? "Look again" : "Find me"}
                </Button>
                {manual}
              </div>
              <div className="mt-4 flex gap-1">
                <Button variant="ghost" size="sm" onClick={props.onAdd}>
                  Scan again
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => props.onDelete(scan.id)}
                >
                  Delete my scan
                </Button>
              </div>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** The code to point a phone at. It jumps when one connects. */
export function QrPrint({
  url,
  connected = false,
}: {
  url?: string;
  connected?: boolean;
}) {
  return (
    <div
      data-connected={connected || undefined}
      className="qr-print my-7 flex size-56 items-center justify-center rounded-xl bg-ink"
    >
      {url ? (
        <QRCodeSVG
          value={url}
          size={192}
          level="M"
          bgColor="#f8f4e3"
          fgColor="#141414"
        />
      ) : (
        <LoadingSpinner size="lg" />
      )}
    </div>
  );
}
