"use client";

import { type ReactNode, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Problem } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import {
  ApiError,
  checkPhoneLink,
  openPhoneLink,
  type PhoneStatus,
  saveScan,
} from "@/features/faces/lib/api";
import { loadFaceTracker } from "@/features/faces/lib/capture";
import { useFaceScan } from "@/features/faces/lib/use-face-scan";
import { Doodle, type Mood } from "./doodle";
import { FaceCamera } from "./face-camera";
import { FACE_PRIVACY } from "./qr-print";

type Progress = "opening" | "ready" | "done" | "expired" | "unreachable";

/** The code is used up, or somebody made a new one. */
const isExpired = (failure: unknown) =>
  failure instanceof ApiError && [404, 409].includes(failure.status);

/** What a phone shows after it read the code on your computer. */
export function PhoneFaceCapture({ token }: { token: string }) {
  const [info, setInfo] = useState<PhoneStatus | null>(null);
  const [progress, setProgress] = useState<Progress>("opening");
  const scan = useFaceScan({
    send: (frames, signal) =>
      saveScan(frames, { token }, signal).catch((failure) => {
        if (isExpired(failure)) setProgress("expired");
        throw failure;
      }),
    onSent: () => setProgress("done"),
  });

  useEffect(() => {
    let gone = false;
    const open = async () => {
      const found = await checkPhoneLink(token);
      if (gone) return;
      setInfo(found);
      if (found.status === "completed") return setProgress("done");
      // Gets ready while they read.
      void loadFaceTracker();
      await openPhoneLink(token);
      if (!gone) setProgress("ready");
    };
    open().catch((failure) => {
      if (!gone) setProgress(isExpired(failure) ? "expired" : "unreachable");
    });
    return () => {
      gone = true;
    };
  }, [token]);

  if (progress === "opening" || scan.sending) {
    return (
      <Message title={scan.sending ? "Got it, one sec" : "One sec"}>
        <Spinner size="xl" />
      </Message>
    );
  }
  if (progress === "expired") {
    return (
      <Message title="This code ran out" mood="oops">
        <p>Make a new one on your computer.</p>
      </Message>
    );
  }
  if (progress === "done") {
    return (
      <Message title="Done!" mood="happy">
        <p>Your photos are on your computer. You can close this.</p>
      </Message>
    );
  }
  if (progress === "unreachable") {
    return (
      <Message title="No luck" mood="oops">
        <p>Couldn't open this link.</p>
        <Button
          variant="primary"
          size="lg"
          className="mt-7"
          onClick={() => window.location.reload()}
        >
          Try again
        </Button>
      </Message>
    );
  }
  if (scan.camera === "on") {
    return (
      <Page>
        <FaceCamera
          {...scan.preview}
          className="w-[min(20rem,50dvh)] max-w-full"
        />
      </Page>
    );
  }
  return (
    <Message title="Find photos of you" mood={scan.error ? "oops" : "hi"}>
      <p>
        {info?.eventName
          ? `Show us your face and we'll look through ${info.eventName}.`
          : "Show us your face and we'll find the photos you're in."}
      </p>
      {info?.handle ? (
        <p className="mt-4 text-pretty font-semibold text-ink">
          This saves your face to @{info.handle}. Not you? Close this page.
        </p>
      ) : null}
      <Problem className="mt-4">{scan.error}</Problem>
      <Button
        variant="primary"
        size="lg"
        onClick={scan.start}
        disabled={scan.camera === "starting"}
        className="mt-7"
      >
        {scan.camera === "starting"
          ? "Opening it"
          : scan.error
            ? "Try again"
            : "Open the camera"}
      </Button>
      <p className="mt-8 text-pretty text-[13px] text-ink-3">{FACE_PRIVACY}</p>
    </Message>
  );
}

function Page({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center overflow-hidden px-6 pb-[max(1.5rem,var(--safe-bottom))] pt-[max(1.5rem,var(--safe-top))]">
      {children}
    </main>
  );
}

function Message({
  title,
  mood,
  children,
}: {
  title: string;
  /** Without one, the children are the picture. */
  mood?: Mood;
  children: ReactNode;
}) {
  return (
    <Page>
      <section
        key={title}
        className="face-step flex max-w-sm flex-col items-center text-center text-[15px] text-ink-2"
      >
        {mood ? <Doodle className="size-40" mood={mood} /> : children}
        <h1 className="lettering mb-2 mt-6 text-4xl leading-tight text-ink">
          {title}
        </h1>
        {mood ? children : null}
      </section>
    </Page>
  );
}
