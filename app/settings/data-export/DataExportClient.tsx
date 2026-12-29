"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { deleteExport, requestDataExport } from "@/app/actions/data-export";
import { still } from "@/components/motion/flights";
import { saveFile } from "@/components/ui/download";
import { Button } from "@/components/ui/kit";
import {
  type BoxPhoto,
  type BoxState,
  PackingBox,
} from "@/components/users/PackingBox";
import PrivacyPanel from "@/components/users/PrivacyPanel";
import { logger } from "@/lib/client-logger";
import { plainError } from "@/lib/plain-error";

interface Export {
  id: string;
  /** "gone" is when it was ready, but it's too old now. */
  state: "building" | "ready" | "failed" | "gone";
  progress: number;
  createdAt: Date;
  completedAt: Date | null;
}

const DAY = 24 * 60 * 60 * 1000;
const when = (time: number) =>
  new Date(time).toLocaleString("en-US", {
    weekday: "long",
    hour: "numeric",
    minute: "2-digit",
  });

export default function DataExportClient({
  latestExport,
  photos,
  count,
}: {
  latestExport: Export | null;
  /** A few of your own, to lie around the box. */
  photos: BoxPhoto[];
  /** Everything you've uploaded. */
  count: number;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  /** You pressed the button. The photos have to get in the box first. */
  const [started, setStarted] = useState(false);
  const [progress, setProgress] = useState(latestExport?.progress ?? 0);
  const [error, setError] = useState<string | null>(null);

  const state = latestExport?.state;
  const packing = started || state === "building";
  const doneAt = latestExport?.completedAt
    ? new Date(latestExport.completedAt).getTime()
    : 0;
  const nextAt = latestExport
    ? new Date(latestExport.createdAt).getTime() + 7 * DAY
    : 0;
  const ready = !packing && state === "ready";
  const wait = !packing && state === "gone" && nextAt > Date.now();
  const failed = !packing && state === "failed";

  const building = state === "building" ? latestExport?.id : undefined;
  useEffect(() => {
    if (!building) return;
    let timer: ReturnType<typeof setTimeout>;
    let left = false;
    const look = async () => {
      const answer = await fetch(`/api/data-export/download/${building}`)
        .then(async (response) => ({
          ok: response.ok,
          progress: Number((await response.json()).progress ?? 0),
        }))
        .catch(() => null);
      if (left) return;
      if (answer?.ok) setProgress(answer.progress);
      // Done, or broken. The page knows which.
      if (answer && (!answer.ok || answer.progress === 100)) router.refresh();
      timer = setTimeout(look, 2000);
    };
    timer = setTimeout(look, 800);
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [building, router]);

  const box: BoxState = packing
    ? "packing"
    : ready
      ? "ready"
      : failed
        ? "tipped"
        : "open";

  const run = async (
    action: () => Promise<{ success: boolean; error?: string }>,
  ) => {
    setBusy(true);
    setError(null);
    try {
      const result = await action();
      if (!result.success) {
        setError(result.error || "That didn't work. Try again?");
      }
      router.refresh();
    } catch (failure) {
      setError("That didn't work. Try again?");
      logger.error(failure);
    } finally {
      setBusy(false);
    }
  };
  const pack = async () => {
    setStarted(true);
    setProgress(0);
    await Promise.all([
      run(requestDataExport),
      new Promise((resolve) => setTimeout(resolve, still() ? 0 : 2600)),
    ]);
    setStarted(false);
  };
  const download = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/data-export/download/${id}?link=1`);
      const data = await response.json();
      if (response.ok) saveFile(data.link);
      else {
        setError(plainError(data.error));
        router.refresh();
      }
    } catch {
      setError("That didn't work. Try again?");
    } finally {
      setBusy(false);
    }
  };

  const things = count
    ? `Get a copy of everything we have about you: all ${count.toLocaleString("en-US")} of your uploads in full quality, your profile, albums, comments, likes and tags.`
    : "Get a copy of everything we have about you: your profile, albums, comments, likes and tags.";
  const [title, text] = packing
    ? [
        "Packing your data",
        progress > 0
          ? `${progress}% done. You can leave and come back.`
          : "Lots of photos can take a few minutes. You can leave and come back.",
      ]
    : ready
      ? [
          "Your data is ready",
          `You can download it until ${when(doneAt + 2 * DAY)}.`,
        ]
      : failed
        ? [
            "Your export didn't work",
            "Something broke while we were packing it.",
          ]
        : wait
          ? [
              "That export is gone",
              `We only keep them for 2 days. You can request a new one on ${when(nextAt)}.`,
            ]
          : ["Request your data", things];

  return (
    <div className="overflow-x-clip px-4 pb-20 pt-6 sm:px-6">
      <PackingBox state={box} photos={photos} />
      <div
        aria-live="polite"
        className="mt-7 flex min-h-44 flex-col items-center text-center"
      >
        <h1 key={title} className="lettering animate-rise text-4xl text-ink">
          {title}
        </h1>
        <p className="mt-2 max-w-md text-balance text-[15px] text-ink-2">
          {text}
        </p>
        {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {ready && latestExport ? (
            <>
              <Button
                variant="primary"
                size="lg"
                disabled={busy}
                onClick={() => void download(latestExport.id)}
              >
                Download
              </Button>
              <Button
                variant="ghost"
                size="lg"
                disabled={busy}
                onClick={() => void run(() => deleteExport(latestExport.id))}
              >
                Delete it
              </Button>
            </>
          ) : packing ? (
            <Button
              variant="ghost"
              disabled={busy || !building}
              onClick={() => {
                if (building) void run(() => deleteExport(building));
              }}
            >
              Stop
            </Button>
          ) : wait ? null : (
            <Button
              variant="primary"
              size="lg"
              disabled={busy}
              onClick={() => void pack()}
            >
              {failed ? "Try again" : "Request my data"}
            </Button>
          )}
        </div>
      </div>
      <section className="mx-auto mt-12 max-w-xl">
        <h2 className="lettering mb-2 text-2xl text-ink">Your privacy</h2>
        <PrivacyPanel />
      </section>
    </div>
  );
}
