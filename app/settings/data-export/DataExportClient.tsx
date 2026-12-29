"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  cancelDataExport,
  deleteExport,
  requestDataExport,
} from "@/app/actions/data-export";
import { buttonClass } from "@/components/ui/button-class";
import { Button } from "@/components/ui/kit";
import {
  type BoxPhoto,
  type BoxState,
  PackingBox,
} from "@/components/users/PackingBox";
import PrivacyPanel from "@/components/users/PrivacyPanel";
import { logger } from "@/lib/client-logger";

interface Export {
  id: string;
  status: "pending" | "processing" | "completed" | "failed" | "cancelled";
  createdAt: Date;
  completedAt: Date | null;
  downloadUrl?: string | null;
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
  /** You pressed the button; the server hasn't said anything yet. */
  const [started, setStarted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const status = latestExport?.status;
  const packing = started || status === "pending" || status === "processing";
  const doneAt = latestExport?.completedAt
    ? new Date(latestExport.completedAt).getTime()
    : 0;
  const gone = status === "completed" && Date.now() - doneAt > 2 * DAY;
  const nextAt = latestExport
    ? new Date(latestExport.createdAt).getTime() + 7 * DAY
    : 0;
  const ready = !packing && status === "completed" && !gone;
  const wait = !packing && gone && nextAt > Date.now();
  const failed = !packing && status === "failed";
  const box: BoxState = packing
    ? "packing"
    : ready
      ? "ready"
      : failed
        ? "tipped"
        : "open";

  // Look in on it now and then.
  useEffect(() => {
    if (!packing) return;
    const timer = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, 3500);
    return () => clearInterval(timer);
  }, [packing, router]);
  useEffect(() => {
    if (status === "pending" || status === "processing") setStarted(false);
  }, [status]);

  const run = async (
    action: () => Promise<{ success: boolean; error?: string }>,
  ) => {
    setBusy(true);
    setError(null);
    try {
      const result = await action();
      if (!result.success) {
        setStarted(false);
        setError(result.error || "That didn't work. Try again?");
      }
      router.refresh();
    } catch (failure) {
      setStarted(false);
      setError("That didn't work. Try again?");
      logger.error(failure);
    } finally {
      setBusy(false);
    }
  };
  const pack = () => {
    setStarted(true);
    void run(requestDataExport);
  };

  const things = count
    ? `Get a copy of everything we have about you: all ${count.toLocaleString("en-US")} of your uploads in full quality, your profile, albums, comments, likes and tags.`
    : "Get a copy of everything we have about you: your profile, albums, comments, likes and tags.";
  const [title, text] = packing
    ? [
        "Packing your data",
        "Lots of photos can take a few minutes. You can leave and come back.",
      ]
    : ready
      ? [
          "Your data is ready",
          `You can download it until ${when(doneAt + 2 * DAY)}.`,
        ]
      : failed
        ? [
            "Your export didn't work",
            "Something broke while we were packing it. It also can't fit more than 5,000 files or 20 GB.",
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
          {ready && latestExport?.downloadUrl ? (
            <>
              <a
                href={latestExport.downloadUrl}
                className={buttonClass("primary", "lg")}
              >
                Download
              </a>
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
              disabled={busy || !latestExport}
              onClick={() => {
                if (latestExport)
                  void run(() => cancelDataExport(latestExport.id));
              }}
            >
              Stop
            </Button>
          ) : wait ? null : (
            <Button variant="primary" size="lg" disabled={busy} onClick={pack}>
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
