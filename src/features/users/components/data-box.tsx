"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { still } from "@/components/motion/flights";
import { Button } from "@/components/ui/button";
import { Problem } from "@/components/ui/field";
import type { LatestExport } from "@/features/users/export";
import {
  deleteExport,
  requestDataExport,
} from "@/features/users/export-actions";
import { useAction } from "@/hooks/use-action";
import { saveFile } from "@/lib/save-file";
import { type BoxPhoto, PackingBox } from "./packing-box";

const DAY = 24 * 60 * 60 * 1000;
const KEPT = 2 * DAY;
const WAIT = 7 * DAY;
/** How long the photos take to get in the box. */
const THROW_MS = 2600;
const ASK_MS = 2000;

const when = (from: string, later: number) =>
  new Date(Date.parse(from) + later).toLocaleString("en-US", {
    weekday: "long",
    hour: "numeric",
    minute: "2-digit",
  });

const ask = async (id: string, query = "") => {
  const response = await fetch(`/api/data-export/download/${id}${query}`);
  return { ok: response.ok, ...(await response.json()) };
};

/** How far the packing is. Loads the page again once it's done, or broken. */
function usePackingProgress(latest: LatestExport | null) {
  const router = useRouter();
  const [progress, setProgress] = useState(latest?.progress ?? 0);
  const building = latest?.state === "building" ? latest.id : null;
  useEffect(() => {
    if (!building) return;
    let gone = false;
    let timer: ReturnType<typeof setTimeout>;
    const look = async () => {
      const answer = await ask(building).catch(() => null);
      if (gone) return;
      if (answer?.ok) setProgress(answer.progress);
      if (answer && (!answer.ok || answer.progress === 100)) router.refresh();
      timer = setTimeout(look, ASK_MS);
    };
    timer = setTimeout(look, ASK_MS / 2);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [building, router]);
  return progress;
}

/** Your photos, and a box to take them home in. */
export function DataBox({
  latest,
  photos,
  count,
}: {
  latest: LatestExport | null;
  /** A few of your own, to lie around the box. */
  photos: BoxPhoto[];
  /** Everything you've uploaded. */
  count: number;
}) {
  const progress = usePackingProgress(latest);
  const [request, requesting] = useAction(async () => {
    // The photos have to get in the box first.
    const [result] = await Promise.all([
      requestDataExport(),
      new Promise((resolve) => setTimeout(resolve, still() ? 0 : THROW_MS)),
    ]);
    return result;
  });
  const [remove, removing] = useAction(deleteExport);
  const [download, downloading] = useAction(async (id: string) => {
    const { ok, link, error } = await ask(id, "?link=1");
    if (!ok) return { success: false, error };
    saveFile(link);
  });
  const error = requesting.error ?? removing.error ?? downloading.error;
  const busy = removing.pending || downloading.pending;

  // The page streams in, so the browser has given up on #data by now.
  useEffect(() => {
    if (window.location.hash === "#data") {
      document.getElementById("data")?.scrollIntoView();
    }
  }, []);

  const state = requesting.pending ? "building" : (latest?.state ?? "none");
  const canAsk = !latest || Date.parse(latest.createdAt) + WAIT < Date.now();
  const askButton = (label: string) => (
    <Button variant="primary" size="lg" onClick={() => request()}>
      {label}
    </Button>
  );
  const views = {
    none: {
      box: "open",
      title: "Request your data",
      text: count
        ? `Get a copy of everything we have about you: all ${count.toLocaleString("en-US")} of your uploads in full quality, your profile, albums, comments, likes and tags.`
        : "Get a copy of everything we have about you: your profile, albums, comments, likes and tags.",
      buttons: askButton("Request my data"),
    },
    building: {
      box: "packing",
      title: "Packing your data",
      text:
        progress > 0 && !requesting.pending
          ? `${progress}% done. You can leave and come back.`
          : "Lots of photos can take a few minutes. You can leave and come back.",
      buttons: (
        <Button
          variant="ghost"
          disabled={busy || requesting.pending}
          onClick={() => latest && remove(latest.id)}
        >
          Stop
        </Button>
      ),
    },
    ready: {
      box: "ready",
      title: "Your data is ready",
      text: latest?.completedAt
        ? `You can download it until ${when(latest.completedAt, KEPT)}.`
        : "",
      buttons: latest ? (
        <>
          <Button
            variant="primary"
            size="lg"
            disabled={busy}
            onClick={() => download(latest.id)}
          >
            Download
          </Button>
          <Button
            variant="ghost"
            size="lg"
            disabled={busy}
            onClick={() => remove(latest.id)}
          >
            Delete it
          </Button>
        </>
      ) : null,
    },
    failed: {
      box: "tipped",
      title: "Your export didn't work",
      text: "Something broke while we were packing it.",
      buttons: askButton("Try again"),
    },
    gone: {
      box: "open",
      title: "That export is gone",
      text: latest
        ? `We only keep them for 2 days. You can request a new one on ${when(latest.createdAt, WAIT)}.`
        : "",
      buttons: null,
    },
  } as const;
  const view = views[state === "gone" && canAsk ? "none" : state];

  return (
    <div>
      <PackingBox state={view.box} photos={photos} />
      <div
        aria-live="polite"
        className="mt-7 flex min-h-44 flex-col items-center text-center"
      >
        <h2
          key={view.title}
          className="lettering animate-rise text-3xl text-ink"
        >
          {view.title}
        </h2>
        <p
          // "Until Tuesday, 5 PM" depends on where you are.
          suppressHydrationWarning
          className="mt-2 max-w-md text-balance text-[15px] text-ink-2"
        >
          {view.text}
        </p>
        <Problem>{error}</Problem>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {view.buttons}
        </div>
      </div>
    </div>
  );
}
