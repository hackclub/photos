"use client";

import { IconChevronUp, IconX } from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { quirk, still } from "@/components/motion/flights";
import { Button, ButtonLink, IconButton } from "@/components/ui/button";
import { forgetThumbs } from "@/features/gallery/lib/thumbs";
import {
  clearFinished,
  clearProblem,
  isBusy,
  retryAll,
  stopAll,
  UPLOADS_FINISHED,
  useUploads,
} from "@/features/uploads/lib/queue";
import { cn } from "@/lib/cn";
import { Face, Piles, Row, useUploadMotion } from "./piles";

function timeLeft(seconds: number | null) {
  if (seconds === null) return "Getting going";
  if (seconds < 5) return "Nearly there";
  if (seconds < 60) return `${Math.ceil(seconds / 5) * 5} seconds left`;
  const minutes = Math.round(seconds / 60);
  return minutes === 1 ? "A minute left" : `${minutes} minutes left`;
}

type Counts = {
  waiting: number;
  done: number;
  failed: number;
  repeats: number;
};

/** What the tray says, and the small print under it. */
function summary(
  { waiting, done, failed, repeats }: Counts,
  online: boolean,
  secondsLeft: number | null,
): [title: string, note?: string] {
  if (waiting > 0) {
    return online
      ? [
          `${done} of ${waiting + done + failed} uploaded`,
          timeLeft(secondsLeft),
        ]
      : ["No internet", "It'll carry on when you're back online"];
  }
  if (failed > 0) {
    return [
      `${failed === 1 ? "1 photo" : `${failed} photos`} didn't upload`,
      done > 0 ? `The other ${done} did` : undefined,
    ];
  }
  if (done > 0) {
    return [
      `${done} added`,
      repeats > 0
        ? `${repeats} ${repeats === 1 ? "was" : "were"} already in there`
        : undefined,
    ];
  }
  return repeats > 0
    ? ["Nothing new there", "They're all in the album already"]
    : ["Stopped"];
}

const SLIDE = "cubic-bezier(0.22, 1.12, 0.36, 1)";

/** The tray stands on the bottom of the screen; its list pushes it up. */
function useSlide() {
  const [open, setOpen] = useState(false);
  const tray = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!open || still()) return;
    const by = list.current?.offsetHeight ?? 0;
    tray.current?.animate(
      { translate: [`0 ${by}px`, "0 0"] },
      { duration: 420, easing: SLIDE },
    );
  }, [open]);
  const toggle = async () => {
    const by = list.current?.offsetHeight;
    if (open && by && !still()) {
      const away = tray.current?.animate(
        { translate: ["0 0", `0 ${by}px`] },
        { duration: 220, easing: "ease-in-out", fill: "forwards" },
      );
      await away?.finished.catch(() => {});
      requestAnimationFrame(() => away?.cancel());
    }
    setOpen(!open);
  };
  return { open, toggle, tray, list };
}

export function UploadTray() {
  const { uploads, problem, online, secondsLeft } = useUploads();
  const router = useRouter();
  const { open, toggle, tray, list } = useSlide();

  // The pages were made before these photos were there.
  useEffect(() => {
    window.addEventListener(UPLOADS_FINISHED, router.refresh);
    return () => window.removeEventListener(UPLOADS_FINISHED, router.refresh);
  }, [router]);

  const waiting = uploads.filter(isBusy);
  const having = (status: string) =>
    uploads.filter((upload) => upload.status === status);
  const done = having("done").sort(
    (a, b) => (a.finishedAt ?? 0) - (b.finishedAt ?? 0),
  );
  const failed = having("failed");
  const repeats = having("duplicate");
  const busy = waiting.length > 0;
  const { heidi, shades } = useUploadMotion(uploads, busy);
  if (uploads.length === 0 && !problem) return null;

  const [title, note] = summary(
    {
      waiting: waiting.length,
      done: done.length,
      failed: failed.length,
      repeats: repeats.length,
    },
    online,
    secondsLeft,
  );
  const albums = new Set(done.map((upload) => upload.eventSlug));
  const [slug] = albums.size === 1 ? albums : [];

  return (
    <div className="fixed inset-x-3 bottom-[calc(4.25rem+var(--safe-bottom))] z-50 space-y-2 sm:left-auto sm:right-4 sm:w-[23rem] md:bottom-4">
      {problem ? (
        <div
          role="alert"
          className="sheet flex items-start gap-2 rounded-panel bg-raised py-2.5 pl-4 pr-2 shadow-2xl"
        >
          <p className="min-w-0 flex-1 py-1 text-sm text-ink [overflow-wrap:anywhere]">
            {problem}
          </p>
          <IconButton
            label="Hide"
            onClick={clearProblem}
            className="size-8 hover:bg-hover"
          >
            <IconX size={16} stroke={2.5} />
          </IconButton>
        </div>
      ) : null}
      {uploads.length > 0 ? (
        <div className="sheet">
          <div
            ref={tray}
            className="overflow-hidden rounded-panel bg-raised shadow-2xl"
          >
            <div className="flex items-center gap-1 pr-2">
              <button
                type="button"
                onClick={toggle}
                aria-expanded={open}
                className="flex min-w-0 flex-1 items-center gap-2 py-3 pl-4 pr-1 text-left"
              >
                {busy || done.length === 0 ? null : (
                  <span
                    aria-hidden="true"
                    className="relative -my-1 mr-2 size-11 shrink-0"
                  >
                    {done.slice(-3).map((upload) => (
                      <span
                        key={upload.id}
                        className="animate-pop absolute inset-0 flex items-center justify-center overflow-hidden rounded-md bg-hover text-ink-2 shadow-[0_2px_8px_rgb(0_0_0/0.5)]"
                        style={{ rotate: `${quirk(upload.id) * 13}deg` }}
                      >
                        <Face upload={upload} />
                      </span>
                    ))}
                  </span>
                )}
                <span className="min-w-0">
                  <span
                    role="status"
                    className="lettering block truncate text-lg leading-tight text-ink"
                  >
                    {title}
                  </span>
                  {note ? (
                    <span className="block truncate text-[13px] tabular-nums text-ink-2">
                      {note}
                    </span>
                  ) : null}
                </span>
                <IconChevronUp
                  size={16}
                  stroke={2.5}
                  className={cn(
                    "shrink-0 text-ink-3 !transition-transform",
                    open && "rotate-180",
                  )}
                />
              </button>
              {busy ? (
                <Button variant="ghost" size="sm" onClick={stopAll}>
                  Stop
                </Button>
              ) : failed.some((upload) => !upload.broken) ? (
                <Button variant="primary" size="sm" onClick={retryAll}>
                  Try again
                </Button>
              ) : slug ? (
                <ButtonLink
                  variant="primary"
                  size="sm"
                  href={`/events/${slug}`}
                >
                  See {done.length === 1 ? "it" : "them"}
                </ButtonLink>
              ) : null}
              {busy ? null : (
                <IconButton
                  label="Close"
                  className="size-9 hover:bg-hover"
                  onClick={() => {
                    clearFinished();
                    forgetThumbs();
                  }}
                >
                  <IconX size={16} stroke={2.5} />
                </IconButton>
              )}
            </div>
            {busy ? (
              <Piles
                waiting={waiting.slice(0, 3)}
                done={done.slice(-4)}
                heidi={heidi}
              />
            ) : null}
            {open ? (
              <div
                ref={list}
                className="max-h-[min(20rem,50dvh)] overflow-y-auto overscroll-contain pb-2"
              >
                <ul>
                  {/* What was there already comes last. */}
                  {[
                    ...uploads.filter((one) => one.status !== "duplicate"),
                    ...repeats,
                  ].map((upload) => (
                    <Row
                      key={upload.id}
                      upload={upload}
                      online={online}
                      shades={shades}
                    />
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
