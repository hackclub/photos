"use client";

import { IconChevronRight, IconDeviceDesktop, IconDeviceMobile, IconPlus, IconX } from "@tabler/icons-react";
import { QRCodeSVG } from "qrcode.react";
import { type RefObject, useEffect, useRef } from "react";
import { Button, IconButton } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { FaceCamera } from "./FaceCamera";
import type { PhoneCapture, Scan, Step } from "./IncludesMeDrawer";

export function FaceSetupView(props: {
  open: boolean; step: Step; mode: "filter" | "blur"; error: string | null; scans: Scan[];
  videoRef: RefObject<HTMLVideoElement | null>; cameraReady: boolean; cameraStarting: boolean;
  capturing: boolean; captureProgress: number; consent: boolean; autoSuggestions: boolean;
  phoneCapture: PhoneCapture | null; creatingPhoneCapture: boolean; processingText: string;
  progress: { indexed: number; total: number; status: string } | null;
  onConsent: (value: boolean) => void; onAutoSuggestions: (value: boolean) => void;
  onClose: () => void; onContinue: () => void; onAdd: () => void; onBack: () => void;
  onCamera: () => void; onCapture: () => void; onPhone: () => void;
  onSearch: (id: string) => void; onDelete: (id: string) => void; onManual?: () => void;
}) {
  const { open, step, mode, error, scans, phoneCapture } = props;
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(props.onClose);
  closeRef.current = props.onClose;
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    dialog?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); closeRef.current(); }
      if (event.key !== "Tab" || !dialog) return;
      const nodes = [...dialog.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), a[href], [tabindex='0']")];
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
        event.preventDefault(); last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first?.focus();
      }
    };
    document.addEventListener("keydown", keydown);
    return () => { document.removeEventListener("keydown", keydown); previous?.focus(); };
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[80] flex justify-end">
      <button type="button" aria-label="Close face setup" className="absolute inset-0 bg-black/65" onClick={props.onClose} tabIndex={-1} />
      <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="face-setup-title"
        className="relative flex h-full w-full max-w-md flex-col border-l border-line bg-surface pb-[env(safe-area-inset-bottom)] text-ink outline-none">
        <header className="flex min-h-16 items-center justify-between border-b border-line px-5">
          <h2 id="face-setup-title" className="text-base font-medium">{mode === "blur" ? "Blur me" : "Includes me"}</h2>
          <div className="flex gap-1">
            {step === "scans" ? <IconButton label="Add a face scan" onClick={props.onAdd}><IconPlus size={18} stroke={1.5} /></IconButton> : null}
            <IconButton label="Close face setup" onClick={props.onClose}><IconX size={18} stroke={1.5} /></IconButton>
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-7">
          {error ? <p role="alert" className="mb-5 rounded-ctl bg-raised p-3 text-sm leading-6 text-red-400">{error}</p> : null}
          {step === "loading" ? <div className="flex justify-center py-20"><LoadingSpinner size="lg" label="Loading saved scans" /></div> : null}
          {step === "intro" ? (
            <section>
              <h3 className="text-2xl font-semibold tracking-tight">{mode === "blur" ? "Find what you want to blur" : "Find your photos"}</h3>
              <p className="mt-3 text-sm leading-6 text-ink-2">
                Use a short live-camera scan to look for your face in this album.
                {mode === "blur" ? " You’ll review matches before sending a blur request." : " Matching isn’t perfect. Results are suggestions, not confirmed tags."}
              </p>
              <div className="mt-7 space-y-5 border-y border-line py-5">
                <label className="flex cursor-pointer items-start gap-3 text-sm leading-6 text-ink-2">
                  <input type="checkbox" checked={props.consent} onChange={(event) => props.onConsent(event.target.checked)} className="mt-1 size-4 shrink-0 accent-current" />
                  <span>I agree to create and store a face template for matching my photos. I can delete my scans in Privacy and data at any time.</span>
                </label>
                <label className="flex cursor-pointer items-start gap-3 text-sm leading-6 text-ink-2">
                  <input type="checkbox" checked={props.autoSuggestions} onChange={(event) => props.onAutoSuggestions(event.target.checked)} className="mt-1 size-4 shrink-0 accent-current" />
                  <span>Keep suggesting new matches in albums I join. Only I can accept them; no one is tagged automatically.</span>
                </label>
              </div>
              <Button variant="primary" className="mt-6 w-full" disabled={!props.consent} onClick={props.onContinue}>Continue to camera</Button>
              {mode === "blur" && props.onManual ? <Button variant="ghost" className="mt-2 w-full" onClick={props.onManual}>Choose photos without a scan</Button> : null}
            </section>
          ) : null}
          {step === "method" ? (
            <section>
              <Button variant="ghost" onClick={props.onBack} className="-ml-3 mb-4">Back</Button>
              <h3 className="text-xl font-semibold tracking-tight">Choose your camera</h3>
              <p className="mt-2 text-sm leading-6 text-ink-2">Use a live camera in good light, with only your face in view.</p>
              <div className="mt-7 divide-y divide-line border-y border-line">
                {[
                  { label: "Use your phone", detail: "Connect with a private QR code", icon: IconDeviceMobile, run: props.onPhone },
                  { label: "Use this camera", detail: "Stay on this device", icon: IconDeviceDesktop, run: props.onCamera },
                ].map(({ label, detail, icon: Icon, run }) => (
                  <button key={label} type="button" onClick={run} className="flex min-h-20 w-full items-center gap-4 py-4 text-left hover:text-ink-2">
                    <Icon size={22} stroke={1.5} className="text-ink-3" />
                    <span className="flex-1"><span className="block text-sm font-medium">{label}</span><span className="mt-1 block text-xs text-ink-3">{detail}</span></span>
                    <IconChevronRight size={18} stroke={1.5} />
                  </button>
                ))}
              </div>
            </section>
          ) : null}
          {step === "phone" ? (
            <section>
              <Button variant="ghost" onClick={props.onBack} className="-ml-3 mb-4">Back</Button>
              <h3 className="text-xl font-semibold tracking-tight">Continue on your phone</h3>
              <p className="mt-2 text-sm leading-6 text-ink-2">Open this code with your phone’s camera. Keep this window open.</p>
              {phoneCapture ? <div className="mx-auto mt-8 w-fit rounded-ctl bg-white p-4"><QRCodeSVG value={phoneCapture.url} size={196} level="M" /></div> : null}
              <p className="mt-5 text-center text-sm text-ink-2">
                {props.creatingPhoneCapture ? <LoadingSpinner label="Creating your private link…" /> : phoneCapture?.status === "opened" ? "Phone connected" : phoneCapture?.status === "processing" ? <LoadingSpinner label="Checking your face…" /> : "Waiting for your phone"}
              </p>
              {!props.creatingPhoneCapture && (!phoneCapture || error) ? <Button className="mt-6 w-full" onClick={props.onPhone}>Make a new QR code</Button> : null}
            </section>
          ) : null}
          {step === "camera" ? (
            <section>
              <Button variant="ghost" onClick={props.onBack} className="-ml-3 mb-4">Back</Button>
              <h3 className="text-xl font-semibold tracking-tight">Look at the camera</h3>
              <p className="mt-2 text-sm leading-6 text-ink-2">Keep your face in view and hold still for a moment.</p>
              <FaceCamera videoRef={props.videoRef} ready={props.cameraReady} starting={props.cameraStarting} progress={props.captureProgress} className="my-8 w-64 max-w-full" />
              <Button variant="primary" className="w-full" disabled={props.capturing || props.cameraStarting}
                onClick={props.cameraReady ? props.onCapture : props.onCamera}>
                {props.capturing ? <LoadingSpinner size="sm" label="Hold still…" /> : props.cameraStarting ? <LoadingSpinner size="sm" label="Opening camera…" /> : props.cameraReady ? "Capture my face" : "Turn on camera"}
              </Button>
            </section>
          ) : null}
          {step === "processing" ? (
            <section className="flex min-h-72 flex-col items-center justify-center text-center">
              <LoadingSpinner size="lg" />
              <h3 className="mt-5 text-lg font-medium">{props.processingText}</h3>
              {props.progress ? <p className="mt-2 text-sm tabular-nums text-ink-2">{props.progress.indexed} of {props.progress.total} photos indexed</p> : null}
              <p className="mt-3 max-w-xs text-xs leading-5 text-ink-3">You can cancel at any time. No match is confirmed automatically.</p>
              <Button variant="ghost" onClick={props.onClose} className="mt-5">Cancel</Button>
            </section>
          ) : null}
          {step === "scans" ? (
            <section>
              <h3 className="text-xl font-semibold tracking-tight">Your saved scans</h3>
              <p className="mt-2 text-sm leading-6 text-ink-2">{mode === "blur" ? "Use a recent, high-quality scan to find photos to review." : "Choose a scan to look through this album."}</p>
              <ul className="mt-6 divide-y divide-line border-y border-line">
                {scans.map((scan, index) => (
                  <li key={scan.id} className="flex items-center gap-3">
                    <button type="button" onClick={() => props.onSearch(scan.id)} className="min-h-20 flex-1 py-4 text-left hover:text-ink-2">
                      <span className="block text-sm font-medium">Face scan {index + 1}</span>
                      <span className="mt-1 block text-xs text-ink-3">Added {new Date(scan.createdAt).toLocaleDateString()}</span>
                    </button>
                    <Button variant="ghost" size="sm" onClick={() => props.onDelete(scan.id)}>Remove</Button>
                  </li>
                ))}
              </ul>
              {!scans.length ? <Button className="mt-5 w-full" onClick={props.onAdd}>Add a face scan</Button> : null}
              {mode === "blur" && props.onManual ? <Button variant="ghost" className="mt-5 w-full" onClick={props.onManual}>Choose photos without a scan</Button> : null}
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}
