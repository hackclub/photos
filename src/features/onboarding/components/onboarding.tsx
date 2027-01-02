"use client";

import { track } from "@vercel/analytics";
import { useEffect, useRef, useState } from "react";
import { deviceCalm, type Jiggle, setJiggle } from "@/components/motion/jiggle";
import { useAlive } from "@/components/motion/use-alive";
import { useTable } from "@/components/motion/use-flights";
import type { Mood } from "@/features/faces/components/doodle";
import { FaceOnboarding } from "@/features/faces/components/face-onboarding";
import { type Discovery, discover } from "@/features/faces/lib/api";
import { completeOnboarding } from "@/features/users/actions";
import { useAction } from "@/hooks/use-action";
import { cn } from "@/lib/cn";
import { Badge } from "./badge";
import { DoneStep, JiggleStep, NameStep, PROMISE, PromiseStep } from "./steps";
import { useHandle } from "./use-handle";
import { useSwing } from "./use-swing";

const STEPS = ["name", "face", "promise", "jiggle", "done"] as const;
type Step = (typeof STEPS)[number];

export type TablePhoto = { id: string; src: string; ratio: number };
/** "looking" while it's going on, and "no" for people who skipped it. */
export type Found = Discovery | "looking" | "no";

/**
 * Getting your name badge. You write your name on it, show it your face, sign
 * it, and then you're in.
 */
export function Onboarding({ photos }: { photos: TablePhoto[] }) {
  const [step, setStep] = useState<Step>("name");
  const name = useHandle();
  const [promise, setPromise] = useState("");
  const [camera, setCamera] = useState(false);
  const [doubt, setDoubt] = useState(false);
  const [found, setFound] = useState<Found>("no");
  const [leaving, setLeaving] = useState(false);
  const rig = useRef<HTMLDivElement>(null);
  const { kick, grab } = useSwing(rig, camera || leaving);
  useAlive();
  useEffect(() => {
    track("onboarding_step_viewed", { step: STEPS.indexOf(step) + 1 });
  }, [step]);

  // The account exists from here on, so the scan belongs to someone.
  const [save, saving] = useAction(completeOnboarding, {
    onSuccess: () => {
      kick(190, 260);
      setStep("face");
    },
  });
  const saveName = async () => {
    if (step !== "name" || !name.isFree || saving.pending) return;
    if (!(await save(name.value))) kick(150);
  };

  // Looking for you goes on while you read the promise.
  const onScanned = (scanId: string) => {
    setCamera(false);
    setFound("looking");
    setStep("promise");
    discover(scanId, false).then(setFound, () =>
      setFound({ count: 0, eventCount: 0, events: [], photos: [] }),
    );
  };
  const onSigned = () => {
    kick(-110, 340);
    // Their device may have answered the next one already.
    setTimeout(() => setStep(deviceCalm() ? "done" : "jiggle"), 900);
  };
  const onJiggle = (answer: Jiggle) => {
    track("onboarding_jiggle", { answer });
    setJiggle(answer);
    kick(answer === "full" ? 420 : 90, answer === "full" ? 300 : 0);
    setStep("done");
  };
  const enter = () => {
    track("onboarding_completed");
    setLeaving(true);
    setTimeout(() => window.location.assign("/"), 420);
  };

  const nameError = saving.error ?? name.error;
  const mood: Mood =
    doubt || (nameError && step === "name")
      ? "oops"
      : (step === "name" && name.isFree) || promise === PROMISE
        ? "happy"
        : "hi";

  return (
    <main className="relative min-h-dvh overflow-clip text-ink">
      <Table
        photos={photos}
        hidden={camera}
        // Phones: only where there's no text.
        sparse={step === "jiggle" || step === "done"}
      />
      <div
        className={cn(
          "pointer-events-none relative mx-auto grid min-h-dvh max-w-4xl content-start gap-x-14 px-6 pb-8 md:grid-cols-[19rem_1fr] md:content-stretch md:items-center md:pb-0",
          camera && "md:grid-cols-1",
        )}
      >
        <div
          ref={rig}
          className={cn(
            "badge-rig pointer-events-auto justify-self-center pt-14 md:pt-0",
            camera && "absolute inset-x-0 top-0 mx-auto w-fit",
          )}
        >
          <Badge
            grab={grab}
            mood={mood}
            name={name.value}
            signature={promise}
            locked={step !== "name"}
            onSubmit={saveName}
            onName={(next) => {
              kick(next.length % 2 ? 26 : -26, 90);
              saving.setError(null);
              name.set(next);
            }}
          />
        </div>
        <div
          className={cn(
            "pointer-events-auto mt-7 flex flex-col items-center text-center md:mt-0 md:justify-center",
            camera ? "pt-6 md:pt-0" : "md:items-start md:text-left",
          )}
        >
          {step === "name" ? (
            <NameStep name={name} error={nameError} busy={saving.pending} />
          ) : step === "face" ? (
            <FaceOnboarding
              onScanned={onScanned}
              onCamera={setCamera}
              onDoubt={(on) => {
                kick(on ? -120 : 120);
                setDoubt(on);
              }}
              onSkip={() => {
                track("onboarding_face_skipped");
                kick(-90);
                setDoubt(false);
                setStep("promise");
              }}
            />
          ) : step === "promise" ? (
            <PromiseStep
              value={promise}
              onChange={setPromise}
              onKick={kick}
              onSigned={onSigned}
            />
          ) : step === "jiggle" ? (
            <JiggleStep onAnswer={onJiggle} />
          ) : (
            <DoneStep found={found} leaving={leaving} onEnter={enter} />
          )}
        </div>
      </div>
    </main>
  );
}

/** Photos lie around the edges: left %, top %, turn. */
const SPOTS = [
  [-3, 5, -8],
  [84, 3, 7],
  [-4, 39, 6],
  [87, 34, -5],
  [1, 72, -6],
  [82, 68, 8],
  [15, 86, 4],
  [66, 88, -7],
] as const;

function Table({
  photos,
  hidden,
  sparse,
}: {
  photos: TablePhoto[];
  hidden: boolean;
  sparse: boolean;
}) {
  const table = useRef<HTMLDivElement>(null);
  useTable(table, 14);
  return (
    <div
      ref={table}
      aria-hidden="true"
      className={cn(
        "absolute inset-0 transition-opacity duration-300",
        hidden && "max-md:opacity-0",
      )}
    >
      {photos.slice(0, SPOTS.length).map((photo, i) => {
        const [left, top, turn] = SPOTS[i];
        const inTheWay = (i > 1 && i < 6) || (i > 5 && sparse);
        return (
          <span
            key={photo.id}
            data-body
            className={cn(
              "absolute block w-32 sm:w-44 lg:w-52",
              inTheWay && "max-md:hidden",
            )}
            style={{
              left: `${left}%`,
              top: `${top}%`,
              aspectRatio: photo.ratio,
            }}
          >
            <img
              src={photo.src}
              alt=""
              className="dealt size-full rounded-lg object-cover"
              style={{
                rotate: `${turn}deg`,
                animationDelay: `${200 + i * 90}ms`,
              }}
            />
          </span>
        );
      })}
    </div>
  );
}
