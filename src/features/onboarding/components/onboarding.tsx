"use client";

import { track } from "@vercel/analytics";
import {
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useDebounce } from "use-debounce";
import { deviceCalm, type Jiggle, setJiggle } from "@/components/motion/jiggle";
import { useAlive } from "@/components/motion/use-alive";
import { useTable } from "@/components/motion/use-flights";
import { Jello } from "@/components/ui/jiggle-picker";
import { Button } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/loading-spinner";
import { Doodle, type Mood } from "@/features/faces/components/doodle";
import { FaceOnboarding } from "@/features/faces/components/face-onboarding";
import { logger } from "@/lib/client-logger";
import { cn } from "@/lib/cn";
import { plainError } from "@/lib/plain-error";
import { useSwing } from "./use-swing";

type Step = "name" | "face" | "promise" | "jiggle" | "done";
const NUMBER: Record<Step, number> = {
  name: 1,
  face: 2,
  promise: 3,
  jiggle: 4,
  done: 5,
};
const PROMISE = "I will be respectful";

type Found = {
  count: number;
  eventCount: number;
  events: { name: string; slug: string; count: number }[];
  photos: { id: string; slug: string }[];
};
export type TablePhoto = { id: string; src: string; ratio: number };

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

/**
 * Getting your name badge. You write your name on it, show it your face, sign
 * it, and then you're in.
 */
export function Onboarding({ photos }: { photos: TablePhoto[] }) {
  const [step, setStep] = useState<Step>("name");
  const [handle, setHandle] = useState("");
  const [asked] = useDebounce(handle, 350);
  const [free, setFree] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [camera, setCamera] = useState(false);
  const [scanned, setScanned] = useState(false);
  const [promise, setPromise] = useState("");
  const [signed, setSigned] = useState(false);
  const [doubt, setDoubt] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // undefined: still looking. null: nobody that looks like you.
  const [found, setFound] = useState<Found | null | undefined>(undefined);
  const table = useRef<HTMLDivElement>(null);
  const rig = useRef<HTMLDivElement>(null);
  const { kick, grab } = useSwing(rig, camera || leaving);
  useAlive();
  useTable(table, 14);

  useEffect(() => {
    fetch("/api/auth/session")
      .then((response) => response.json())
      .then((data) => {
        if (data.user?.handle) {
          track("onboarding_already_completed");
          window.location.replace("/");
        } else if (!data.user && !data.onboardingUser) {
          window.location.replace("/");
        } else {
          track("onboarding_started", {
            has_existing_user: Boolean(data.user),
            has_onboarding_user: Boolean(data.onboardingUser),
          });
        }
      })
      .catch((failure) => logger.error(failure));
  }, []);
  useEffect(() => {
    track("onboarding_step_viewed", { step: NUMBER[step] });
  }, [step]);

  useEffect(() => {
    if (asked.length < 3) return;
    let stale = false;
    import("@/features/onboarding/actions")
      .then(({ checkHandleAvailability }) => checkHandleAvailability(asked))
      .then((result) => {
        if (stale) return;
        setFree(result.available);
        setError(result.available ? "" : plainError(result.error));
      })
      .catch(() => {
        if (!stale) setError("Couldn't check that one. Try again?");
      });
    return () => {
      stale = true;
    };
  }, [asked]);

  const saveName = async (event: FormEvent) => {
    event.preventDefault();
    if (step !== "name" || busy || !free || asked !== handle) return;
    setBusy(true);
    setError("");
    try {
      // The account exists from here on, so the scan belongs to someone.
      const { completeOnboarding } = await import(
        "@/features/onboarding/actions"
      );
      const created = await completeOnboarding({ handle });
      if (!created.success) {
        track("onboarding_failed", {
          handle_length: handle.length,
          error: created.error || "unknown",
        });
        setError(plainError(created.error));
        kick(150);
        return;
      }
      track("onboarding_account_created", { handle_length: handle.length });
      kick(190, 260);
      setStep("face");
    } catch (failure) {
      logger.error(failure);
      setError(plainError(null));
    } finally {
      setBusy(false);
    }
  };

  // Looking for you goes on while you read the promise.
  const onScanned = useCallback((scanId: string) => {
    setScanned(true);
    setCamera(false);
    setFound(undefined);
    fetch("/api/face/discover", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ scanId }),
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((result) => setFound((result as Found | null) ?? null))
      .catch(() => setFound(null));
    setStep("promise");
  }, []);

  const typePromise = (value: string) => {
    let right = 0;
    while (
      right < Math.min(value.length, PROMISE.length) &&
      value[right].toLowerCase() === PROMISE[right].toLowerCase()
    )
      right++;
    if (right === promise.length && value.length > right) {
      kick(right % 2 ? 90 : -90);
      setError("");
      return;
    }
    if (right > promise.length) kick(right % 2 ? 14 : -14, 60);
    setPromise(PROMISE.slice(0, right));
    setError("");
  };
  const sign = (event: FormEvent) => {
    event.preventDefault();
    if (promise.length < PROMISE.length || signed) return;
    setSigned(true);
    kick(-110, 340);
    // Their device already answered this one.
    setTimeout(() => setStep(deviceCalm() ? "done" : "jiggle"), 900);
  };
  const answerJiggle = (answer: Jiggle) => {
    track("onboarding_jiggle", { answer });
    setJiggle(answer);
    kick(answer === "full" ? 420 : 90, answer === "full" ? 300 : 0);
    setStep("done");
  };
  const enter = () => {
    track("onboarding_completed", { handle_length: handle.length });
    setLeaving(true);
    setTimeout(() => {
      window.location.href = "/";
    }, 420);
  };

  const spotted = Boolean(found && found.count > 0);
  const mood: Mood =
    doubt || (error && step === "name")
      ? "oops"
      : (step === "name" && free) || promise.length === PROMISE.length
        ? "happy"
        : "hi";
  return (
    <div className="relative min-h-dvh overflow-clip text-ink">
      <div
        ref={table}
        aria-hidden="true"
        className={cn(
          "absolute inset-0 transition-opacity duration-300",
          camera && "max-md:opacity-0",
        )}
      >
        {photos.slice(0, SPOTS.length).map((photo, i) => (
          <span
            key={photo.id}
            data-body
            className={cn(
              "absolute block w-32 sm:w-44 lg:w-52",
              // Phones: only where there's no text.
              ((i > 1 && i < 6) ||
                (i > 5 && (step === "jiggle" || step === "done"))) &&
                "max-md:hidden",
            )}
            style={{
              left: `${SPOTS[i][0]}%`,
              top: `${SPOTS[i][1]}%`,
              aspectRatio: photo.ratio,
            }}
          >
            <img
              src={photo.src}
              alt=""
              className="dealt size-full rounded-lg object-cover"
              style={{
                rotate: `${SPOTS[i][2]}deg`,
                animationDelay: `${200 + i * 90}ms`,
              }}
            />
          </span>
        ))}
      </div>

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
          <div
            {...grab}
            className="relative flex w-56 cursor-grab touch-none select-none flex-col items-center rounded-3xl bg-ink px-5 pb-4 pt-8 text-outline md:shadow-[0_30px_60px_-20px_rgb(0_0_0/0.9)] active:cursor-grabbing md:w-72 md:pb-7"
          >
            <span
              aria-hidden="true"
              className="absolute bottom-[calc(100%-1.4rem)] left-1/2 h-[120vh] w-5 -translate-x-1/2 bg-accent"
            />
            <span
              aria-hidden="true"
              className="absolute top-2.5 h-3.5 w-14 rounded-full bg-canvas"
            />
            <div className="flex h-24 items-center justify-center md:h-40">
              <Doodle mood={mood} className="size-24 text-outline md:size-36" />
            </div>
            <p className="lettering mt-3 text-lg leading-none">Hi! I'm</p>
            <form
              onSubmit={saveName}
              id="name-form"
              className="w-full [container-type:inline-size]"
            >
              <input
                aria-label="Your username"
                value={handle}
                readOnly={step !== "name"}
                maxLength={20}
                spellCheck={false}
                autoCapitalize="off"
                autoComplete="off"
                autoCorrect="off"
                // biome-ignore lint/a11y/noAutofocus: writing your name is the whole step
                autoFocus
                onChange={(event) => {
                  const next = event.target.value
                    .toLowerCase()
                    .replace(/[\s-]+/g, "_")
                    .replace(/[^a-z0-9_]/g, "");
                  kick(next.length % 2 ? 26 : -26, 90);
                  setHandle(next);
                  setFree(null);
                  setError("");
                }}
                placeholder="your name"
                className="badge-name lettering mt-1 h-14 w-full bg-transparent text-center leading-none text-outline outline-none placeholder:text-outline/30"
                style={{
                  fontSize: `min(2.6rem, ${(100 / (Math.max(6, handle.length || 9) * 0.66)).toFixed(1)}cqw)`,
                }}
              />
            </form>
            {/* What you type to sign lands right here. */}
            <p
              aria-hidden="true"
              className="lettering flex h-8 w-44 items-end justify-center whitespace-pre border-b-2 border-outline/25 pb-0.5 text-[15px] leading-none text-accent md:w-52 md:text-lg"
            >
              {promise.split("").map((letter, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: only grows at the end
                <span key={i} className="inked">
                  {letter}
                </span>
              ))}
            </p>
          </div>
        </div>

        <div
          className={cn(
            "pointer-events-auto mt-7 flex flex-col items-center text-center md:mt-0 md:justify-center",
            camera ? "pt-6 md:pt-0" : "md:items-start md:text-left",
          )}
        >
          {step === "name" ? (
            <div key="name" className="face-step max-w-sm">
              <h1 className="lettering text-balance text-4xl leading-none md:text-5xl">
                Hey! Who are you?
              </h1>
              <p className="mt-3 text-[15px] text-ink-2">
                Write a username on your badge. People see that and your Slack
                picture, not your real name.
              </p>
              <p
                aria-live="polite"
                className="mt-4 flex h-6 items-center gap-2 text-[15px] font-semibold max-md:justify-center"
              >
                {error ? (
                  <span className="text-danger">{error}</span>
                ) : handle.length >= 3 && free ? (
                  `${handle} is yours if you want it`
                ) : handle.length >= 3 ? (
                  <LoadingSpinner size="sm" />
                ) : null}
              </p>
              <Button
                type="submit"
                form="name-form"
                variant="primary"
                size="lg"
                className="mt-3"
                disabled={!free || busy || asked !== handle}
              >
                That's me
              </Button>
              <p className="mt-6 text-[13px] text-ink-3">
                By joining you agree to the{" "}
                <a
                  className="text-ink-2 hover:text-ink"
                  href="https://hackclub.com/privacy-and-terms"
                >
                  privacy policy
                </a>{" "}
                and{" "}
                <a
                  className="text-ink-2 hover:text-ink"
                  href="https://hackclub.com/conduct"
                >
                  code of conduct
                </a>
                .
              </p>
            </div>
          ) : null}

          {step === "face" ? (
            <FaceOnboarding
              onScanned={onScanned}
              onSkip={() => {
                kick(-90);
                setDoubt(false);
                track("onboarding_face_skipped");
                setStep("promise");
              }}
              onCamera={setCamera}
              onDoubt={(on) => {
                kick(on ? -120 : 120);
                setDoubt(on);
              }}
            />
          ) : null}

          {step === "promise" ? (
            <form key="promise" onSubmit={sign} className="face-step max-w-md">
              <h1 className="lettering text-balance text-4xl leading-none md:text-5xl">
                Now sign it
              </h1>
              <p className="mt-3 text-[15px] text-ink-2">
                Be nice, don't post anything gross, and if someone doesn't want
                to be in a photo, listen to them. Type this:
              </p>
              <label className="relative mt-6 block cursor-text">
                <span
                  aria-hidden="true"
                  className="lettering block text-[1.7rem] leading-tight md:text-4xl"
                >
                  {PROMISE.split("").map((letter, i) => (
                    <span
                      // biome-ignore lint/suspicious/noArrayIndexKey: fixed text
                      key={i}
                      data-on={i < promise.length || undefined}
                      data-next={i === promise.length || undefined}
                      className="promise-letter"
                    >
                      {letter === " " ? "\u00a0" : letter}
                      {letter === " " ? <wbr /> : null}
                    </span>
                  ))}
                </span>
                <input
                  aria-label={`Type "${PROMISE}"`}
                  value={promise}
                  // biome-ignore lint/a11y/noAutofocus: typing is the whole step
                  autoFocus
                  spellCheck={false}
                  autoCapitalize="off"
                  autoComplete="off"
                  autoCorrect="off"
                  onChange={(event) => typePromise(event.target.value)}
                  onPaste={(event) => {
                    event.preventDefault();
                    setError("Nice try. Type it!");
                    kick(160);
                  }}
                  className="absolute inset-0 size-full cursor-text opacity-0"
                />
              </label>
              <p className="mt-2 h-5 text-sm text-danger">{error}</p>
              <Button
                type="submit"
                variant="primary"
                size="lg"
                className="mt-3"
                disabled={promise.length < PROMISE.length || signed}
              >
                Sign it
              </Button>
            </form>
          ) : null}

          {step === "jiggle" ? (
            <div key="jiggle" className="face-step max-w-md">
              <h1 className="lettering text-balance text-4xl leading-none md:text-5xl">
                Do you like jiggle?
              </h1>
              <Jello className="mt-5 h-auto w-44 rounded-xl max-md:mx-auto md:w-72" />
              <p className="mt-4 text-pretty text-[15px] text-ink-2">
                Photos here can wobble when you scroll and swing around on the
                map. Some people love it, some people get seasick.
              </p>
              <div className="mt-5 flex flex-wrap gap-2 max-md:justify-center">
                <Button
                  variant="primary"
                  size="lg"
                  onClick={() => answerJiggle("full")}
                >
                  Yes, jiggle
                </Button>
                <Button size="lg" onClick={() => answerJiggle("some")}>
                  A bit
                </Button>
                <Button size="lg" onClick={() => answerJiggle("little")}>
                  No
                </Button>
              </div>
              <p className="mt-4 text-[13px] text-ink-3">
                You can change it in the menu whenever you like.
              </p>
            </div>
          ) : null}

          {step === "done" ? (
            <div key="done" className="face-step max-w-md">
              <h1 className="lettering text-balance text-4xl leading-none md:text-5xl">
                {spotted && found
                  ? `Found you in ${found.count} photo${found.count === 1 ? "" : "s"}!`
                  : "You're in!"}
              </h1>
              {spotted && found ? (
                <ul className="mt-5 grid grid-cols-4 gap-2">
                  {found.photos.slice(0, 8).map((photo, i) => (
                    <li key={photo.id}>
                      <img
                        src={`/media/${photo.id}/thumbnail?size=sm`}
                        alt=""
                        onError={(event) => {
                          event.currentTarget.style.visibility = "hidden";
                        }}
                        className="dealt aspect-square w-full rounded-lg object-cover"
                        style={{ animationDelay: `${i * 70}ms` }}
                      />
                    </li>
                  ))}
                </ul>
              ) : null}
              <p className="mt-3 text-[15px] text-ink-2">
                {spotted && found
                  ? `At ${found.events
                      .map((event) => event.name)
                      .filter(Boolean)
                      .slice(0, 3)
                      .join(
                        ", ",
                      )}${found.eventCount > 3 ? ` and ${found.eventCount - 3} more` : ""}. Join the albums to see everything.`
                  : scanned && found === undefined
                    ? "We're still looking for you. Your photos will be on your profile."
                    : scanned
                      ? "Couldn't find you in any photos yet. When we do, they'll be on your profile."
                      : "Find your events, join their albums and add your photos."}
              </p>
              <Button
                variant="primary"
                size="lg"
                className="mt-6"
                disabled={leaving}
                onClick={enter}
              >
                Show me the photos
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
