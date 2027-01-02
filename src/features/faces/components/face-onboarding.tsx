"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Problem } from "@/components/ui/field";
import { saveScan } from "@/features/faces/lib/api";
import { useFaceScan } from "@/features/faces/lib/use-face-scan";
import { usePhoneLink } from "@/features/faces/lib/use-phone-link";
import { cn } from "@/lib/cn";
import { FaceCamera } from "./face-camera";
import { FACE_PRIVACY, QrPrint } from "./qr-print";

/** One more reason each time they try to skip. After the last one, they can. */
const PLEAS = [
  {
    title: "Come on, it's 10 seconds!",
    text: "People might already have photos of you in here. If you skip this, we can't tell which ones, and you'd have to dig through every album yourself.",
    yes: "Okay, let's do it",
    no: "I still want to skip",
  },
  {
    title: "Pretty please?",
    text: "Look left, look right, done. We don't keep the pictures, and you can delete your scan whenever you like. It's really cool when it finds you!",
    yes: "Fine, scan my face",
    no: "No thanks, skip it",
  },
];
const QUIET =
  "py-2 underline decoration-ink-3/40 underline-offset-4 hover:text-ink";
const isPhone = () => !window.matchMedia("(min-width: 768px)").matches;

export function FaceOnboarding({
  onScanned,
  onSkip,
  onCamera,
  onDoubt,
}: {
  /** Once a scan is saved. Looking for them goes on in the background. */
  onScanned: (scanId: string) => void;
  onSkip: () => void;
  /** The camera takes the stage, or gives it back. */
  onCamera: (on: boolean) => void;
  /** They're about to skip, or changed their mind. */
  onDoubt: (on: boolean) => void;
}) {
  const [inCamera, setInCamera] = useState(false);
  /** How many times they've said skip. */
  const [pleas, setPleas] = useState(0);
  const scan = useFaceScan({
    send: (frames, signal) => saveScan(frames, { highQuality: true }, signal),
    onSent: ({ scan: saved }) => saved && onScanned(saved.id),
  });
  const phone = usePhoneLink({
    wanted: !inCamera && !isPhone(),
    mode: "blur",
    autoSuggestions: true,
    onScanned,
  });

  const showCamera = (on: boolean) => {
    setInCamera(on);
    onCamera(on);
    if (on) void scan.start();
    else scan.stop();
  };
  const plead = (times: number) => {
    setPleas(times);
    onDoubt(times > 0);
  };

  if (inCamera) {
    return (
      <div key="camera" className="face-step flex flex-col items-center">
        <FaceCamera {...scan.preview} className="w-[min(17rem,44dvh)]" />
        <div className="mt-4 flex min-h-20 flex-col items-center gap-3 text-center">
          <Problem>{scan.error}</Problem>
          {scan.error ? (
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => showCamera(false)}>
                Back
              </Button>
              <Button variant="primary" onClick={scan.start}>
                Try again
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  const plea = PLEAS[pleas - 1];
  if (plea) {
    return (
      <div key={`plea-${pleas}`} className="face-step max-w-md">
        <h1 className="lettering text-balance text-4xl leading-none md:text-5xl">
          {plea.title}
        </h1>
        <p className="mt-3 text-pretty text-[15px] text-ink-2">{plea.text}</p>
        <Button
          variant="primary"
          size="lg"
          className="mt-6"
          onClick={() => {
            plead(0);
            // Computers go back to the code, phones straight to the camera.
            if (isPhone()) showCamera(true);
          }}
        >
          {plea.yes}
        </Button>
        <p className="mt-6 text-[13px] text-ink-3">
          <button
            type="button"
            className={QUIET}
            onClick={() => (pleas < PLEAS.length ? plead(pleas + 1) : onSkip())}
          >
            {plea.no}
          </button>
        </p>
      </div>
    );
  }

  const noCode = Boolean(phone.error && !phone.url);
  return (
    <div key="scan" className="face-step max-w-md">
      <h1 className="lettering text-balance text-4xl leading-none md:text-5xl">
        Let's find photos of you
      </h1>
      <p className="mt-3 text-pretty text-[15px] text-ink-2 md:hidden">
        Show us your face and we'll look for you in every album. It takes about
        10 seconds.
      </p>
      <p className="mt-3 text-pretty text-[15px] text-ink-2 max-md:hidden">
        Grab your phone and point its camera at this. It takes about 10 seconds,
        then we'll look for you in every album.
      </p>
      {noCode ? null : (
        <div className="max-md:hidden [&>*]:my-5">
          <QrPrint url={phone.url} connected={phone.connected} />
        </div>
      )}
      <Problem>{phone.error}</Problem>
      {phone.connected ? (
        <p
          aria-live="polite"
          className="text-[15px] font-semibold max-md:hidden"
        >
          {phone.status === "processing"
            ? "Got it, one moment"
            : "Nice, now finish it on your phone"}
        </p>
      ) : null}
      <Button
        variant="primary"
        size="lg"
        className={cn("mt-5", !noCode && "md:hidden")}
        onClick={() => showCamera(true)}
      >
        Scan my face
      </Button>
      <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-ink-3 max-md:justify-center">
        {noCode ? null : (
          <button
            type="button"
            className={cn(QUIET, "max-md:hidden")}
            onClick={() => showCamera(true)}
          >
            No phone? Use this camera, it's just blurrier
          </button>
        )}
        <button type="button" className={QUIET} onClick={() => plead(1)}>
          Skip
        </button>
      </p>
      <p className="mt-4 text-pretty text-[13px] text-ink-3">{FACE_PRIVACY}</p>
    </div>
  );
}
