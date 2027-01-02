"use client";
import {
  IconCheck,
  IconChevronUp,
  IconPhoto,
  IconRefresh,
  IconVideo,
  IconX,
} from "@tabler/icons-react";
import {
  memo,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { IntentLink } from "@/components/layout/intent-link";
import { quirk, still } from "@/components/motion/flights";
import { buttonClass } from "@/components/ui/button-class";
import { Heidi } from "@/components/ui/heidi";
import { forgetThumbs, useThumb } from "@/features/gallery/lib/thumbs";
import type { UploadFile } from "@/features/uploads/lib/client-upload";
import { cn } from "@/lib/cn";
import { useUpload } from "./upload-provider";

const isWaiting = (file: UploadFile) =>
  file.status === "pending" ||
  file.status === "uploading" ||
  file.status === "processing";

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024)
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

function timeLeft(seconds: number) {
  if (seconds < 5) return "Nearly there";
  if (seconds < 60) return `${Math.ceil(seconds / 5) * 5} seconds left`;
  const minutes = Math.round(seconds / 60);
  return minutes === 1 ? "A minute left" : `${minutes} minutes left`;
}

function Face({ file, wanted }: { file: UploadFile; wanted?: boolean }) {
  const thumb = useThumb(file.preview, wanted);
  const Icon = file.kind === "video" ? IconVideo : IconPhoto;
  return thumb ? (
    <img
      src={thumb}
      alt=""
      draggable={false}
      className="size-full object-cover"
    />
  ) : (
    <Icon size={18} stroke={2} />
  );
}

// ------------------------------------------------------------- the piles --

const PRINT = 46;

/**
 * Photos wait in the left pile. Heidi runs across, and each one that's done
 * hops over to the right pile.
 */
function Piles({
  waiting,
  done,
  heidi,
}: {
  waiting: UploadFile[];
  done: UploadFile[];
  heidi: RefObject<HTMLDivElement | null>;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(0);
  useLayoutEffect(() => {
    const node = track.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setWide(node.clientWidth));
    observer.observe(node);
    setWide(node.clientWidth);
    return () => observer.disconnect();
  }, []);
  // Bottom of each pile first.
  const prints = [
    ...waiting.map((file, i) => ({ file, over: false, z: 10 - i })),
    ...done.map((file, i) => ({ file, over: true, z: 20 + i })),
  ];
  return (
    <div ref={track} aria-hidden="true" className="relative mx-4 mb-3.5 h-13">
      {prints.map(({ file, over, z }) => {
        const luck = quirk(file.id);
        return (
          <div
            key={file.id}
            className="carried absolute left-0 top-0.5"
            style={{
              zIndex: z,
              transform: `translateX(${over ? Math.max(0, wide - PRINT) : 0}px) rotate(${luck * 13}deg)`,
            }}
          >
            <div
              data-over={over || undefined}
              className="carried-hop flex items-center justify-center overflow-hidden rounded-md bg-hover text-ink-2 shadow-[0_2px_8px_rgb(0_0_0/0.5)]"
              style={{ width: PRINT, height: PRINT }}
            >
              <Face file={file} />
            </div>
          </div>
        );
      })}
      <div
        className="absolute bottom-1 overflow-hidden"
        style={{ left: PRINT + 6, right: PRINT + 6, height: 48 }}
      >
        <div ref={heidi} className="absolute bottom-0 left-0 w-full">
          <Heidi width={66} height={37} className="max-w-none" />
        </div>
      </div>
    </div>
  );
}

// -------------------------------------------------------------- the list --

type RowActions = {
  cancelFile: (id: string) => void;
  retryFile: (id: string) => void;
  removeFile: (id: string) => void;
};

const Row = memo(function Row({
  file,
  online,
  shades,
  cancelFile,
  retryFile,
  removeFile,
}: RowActions & {
  file: UploadFile;
  online: boolean;
  shades: RefObject<Map<string, HTMLElement>>;
}) {
  const row = useRef<HTMLLIElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const node = row.current;
    if (!node || seen) return;
    const observer = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && setSeen(true),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [seen]);

  const running = file.status === "uploading" || file.status === "processing";
  const failed = file.status === "error" || file.status === "cancelled";
  const status = {
    preparing: "Getting it ready",
    pending: online ? "Up next" : "Waiting for internet",
    uploading: file.converting ? "Getting it ready" : "Uploading",
    processing: "Almost done",
    success: "Done",
    duplicate: "Already in the album",
    cancelled: "Stopped",
    error: file.error || "Didn't go through",
  }[file.status];

  const button = (
    label: string,
    act: (id: string) => void,
    Icon: typeof IconX,
  ) => (
    <button
      type="button"
      onClick={() => act(file.id)}
      aria-label={label}
      title={label}
      className="flex size-8 shrink-0 items-center justify-center rounded-full text-ink-2 hover:bg-hover hover:text-ink"
    >
      <Icon size={16} stroke={2.5} />
    </button>
  );
  return (
    <li
      ref={row}
      className="flex items-center gap-3 px-4 py-1.5 [contain-intrinsic-size:auto_3.5rem] [content-visibility:auto]"
    >
      <div className="relative flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-md bg-hover text-ink-2">
        <Face file={file} wanted={seen} />
        {/* The photo comes out of the dark as it goes up. */}
        {isWaiting(file) ? (
          <span
            ref={(node) => {
              if (node) shades.current.set(file.id, node);
              else shades.current.delete(file.id);
            }}
            className="absolute inset-0 origin-top bg-black/70"
          />
        ) : null}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-ink">
          {file.file.name}
        </p>
        <p
          className={cn(
            "flex items-center gap-1 truncate text-[13px]",
            file.status === "error" ? "text-danger" : "text-ink-2",
          )}
        >
          {file.status === "success" ? (
            <IconCheck size={14} stroke={3} />
          ) : null}
          {status}
          {isWaiting(file) ? `, ${formatBytes(file.file.size)}` : null}
        </p>
      </div>
      {failed && !file.invalidImage
        ? button("Try again", retryFile, IconRefresh)
        : null}
      {running || file.status === "pending"
        ? button("Stop", cancelFile, IconX)
        : button("Hide", removeFile, IconX)}
    </li>
  );
});

// -------------------------------------------------------------- the tray --

export default function GlobalUploader() {
  const {
    files,
    isMinimized,
    setIsMinimized,
    cancelUpload,
    clearCompleted,
    retryAll,
    cancelFile,
    retryFile,
    removeFile,
    error,
    setError,
    uploadSpeed,
    timeRemaining,
    online,
    progressOf,
  } = useUpload();

  const { rows, waiting, done, failed, repeats, total, slug } = useMemo(() => {
    const wanted = files.filter(
      (f) => f.status !== "duplicate" && f.status !== "cancelled",
    );
    const done = files
      .filter((f) => f.status === "success")
      .sort((a, b) => (a.finishedAt ?? 0) - (b.finishedAt ?? 0));
    const slugs = new Set(done.map((f) => f.eventSlug).filter(Boolean));
    return {
      // What's still going first, what was there already last.
      rows: [
        ...files.filter((f) => f.status !== "duplicate"),
        ...files.filter((f) => f.status === "duplicate"),
      ],
      waiting: files.filter(isWaiting),
      done,
      failed: files.filter((f) => f.status === "error").length,
      repeats: files.filter((f) => f.status === "duplicate").length,
      total: wanted.length,
      slug: slugs.size === 1 ? [...slugs][0] : undefined,
    };
  }, [files]);
  const busy = waiting.length > 0;

  // Everything that moves with the upload is drawn here, once a frame, straight
  // onto the elements. React only hears about it when a photo is done.
  const heidi = useRef<HTMLDivElement>(null);
  const shades = useRef(new Map<string, HTMLElement>());
  const latest = useRef(files);
  latest.current = files;
  const shown = useRef(0);
  useEffect(() => {
    if (!busy) {
      shown.current = 0;
      return;
    }
    let frame = 0;
    let before = performance.now();
    let drawn = -1;
    const seen = new Map<string, number>();
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const ease = 1 - Math.exp(-Math.min(100, now - before) / 260);
      before = now;
      let size = 0;
      let sent = 0;
      for (const file of latest.current) {
        if (!isWaiting(file) && file.status !== "success") continue;
        size += file.file.size;
        sent += file.file.size * progressOf(file.id);
      }
      const goal = size ? sent / size : 0;
      // Runs towards where the upload is; never backwards when files are added.
      shown.current += Math.max(0, goal - shown.current) * ease;
      if (heidi.current && Math.abs(shown.current - drawn) > 0.0004) {
        drawn = shown.current;
        heidi.current.style.transform = `translateX(calc(${(drawn * 100).toFixed(2)}% - ${(drawn * 66).toFixed(1)}px))`;
      }
      for (const [id, shade] of shades.current) {
        const was = seen.get(id) ?? 0;
        const next = was + (progressOf(id) - was) * ease;
        if (Math.abs(next - was) < 0.0008) continue;
        seen.set(id, next);
        shade.style.transform = `scaleY(${(1 - next).toFixed(3)})`;
      }
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [busy, progressOf]);

  // The tray stands on the bottom of the screen; opening the list pushes it up.
  const tray = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const toggled = useRef(false);
  useLayoutEffect(() => {
    if (isMinimized || !toggled.current || still()) return;
    toggled.current = false;
    const by = list.current?.offsetHeight ?? 0;
    tray.current?.animate([{ translate: `0 ${by}px` }, { translate: "0 0" }], {
      duration: 420,
      easing: "cubic-bezier(0.22, 1.12, 0.36, 1)",
    });
  }, [isMinimized]);
  const toggle = () => {
    const by = list.current?.offsetHeight ?? 0;
    if (isMinimized || !by || still()) {
      toggled.current = true;
      setIsMinimized(!isMinimized);
      return;
    }
    const away = tray.current?.animate(
      [{ translate: "0 0" }, { translate: `0 ${by}px` }],
      { duration: 220, easing: "cubic-bezier(0.4, 0, 0.6, 1)", fill: "both" },
    );
    if (away) {
      away.onfinish = () => {
        setIsMinimized(true);
        requestAnimationFrame(() => away.cancel());
      };
    }
  };

  if (files.length === 0 && !error) return null;

  const count = (n: number) => (n === 1 ? "1 photo" : `${n} photos`);
  const title = busy
    ? online
      ? `${done.length} of ${total} uploaded`
      : "No internet"
    : failed > 0
      ? `${count(failed)} didn't upload`
      : done.length > 0
        ? `${done.length} added`
        : repeats > 0
          ? "Nothing new there"
          : "Stopped";
  const note = busy
    ? online
      ? timeRemaining !== null && uploadSpeed > 0
        ? timeLeft(timeRemaining)
        : "Getting going"
      : "It'll carry on when you're back online"
    : failed > 0
      ? done.length > 0
        ? `The other ${done.length} did`
        : null
      : repeats > 0
        ? done.length > 0
          ? `${repeats} ${repeats === 1 ? "was" : "were"} already in there`
          : "They're all in the album already"
        : null;

  return (
    <div className="fixed inset-x-3 bottom-[calc(4.25rem+var(--safe-bottom))] z-50 space-y-2 sm:left-auto sm:right-4 sm:w-[23rem] md:bottom-4">
      {error ? (
        <div
          role="alert"
          className="sheet flex items-start gap-2 rounded-panel bg-raised py-2.5 pl-4 pr-2 shadow-2xl"
        >
          <p className="min-w-0 flex-1 py-1 text-sm text-ink [overflow-wrap:anywhere]">
            {error}
          </p>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Hide"
            className="flex size-8 shrink-0 items-center justify-center rounded-full text-ink-2 hover:bg-hover hover:text-ink"
          >
            <IconX size={16} stroke={2.5} />
          </button>
        </div>
      ) : null}

      {files.length > 0 ? (
        <div className="sheet">
          <div
            ref={tray}
            className="overflow-hidden rounded-panel bg-raised shadow-2xl"
          >
            <div className="flex items-center gap-1 pr-2">
              <button
                type="button"
                onClick={toggle}
                aria-expanded={!isMinimized}
                className="flex min-w-0 flex-1 items-center gap-2 py-3 pl-4 pr-1 text-left"
              >
                {busy || done.length === 0 ? null : (
                  <span
                    aria-hidden="true"
                    className="relative -my-1 mr-2 size-11 shrink-0"
                  >
                    {done.slice(-3).map((file) => (
                      <span
                        key={file.id}
                        className="animate-pop absolute inset-0 flex items-center justify-center overflow-hidden rounded-md bg-hover text-ink-2 shadow-[0_2px_8px_rgb(0_0_0/0.5)]"
                        style={{ rotate: `${quirk(file.id) * 13}deg` }}
                      >
                        <Face file={file} />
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
                    !isMinimized && "rotate-180",
                  )}
                />
              </button>
              {busy ? (
                <button
                  type="button"
                  onClick={cancelUpload}
                  className={buttonClass("ghost", "sm")}
                >
                  Stop
                </button>
              ) : files.some(
                  (file) => file.status === "error" && !file.invalidImage,
                ) ? (
                <button
                  type="button"
                  onClick={retryAll}
                  className={buttonClass("primary", "sm")}
                >
                  Try again
                </button>
              ) : slug && done.length > 0 ? (
                <IntentLink
                  href={`/events/${slug}`}
                  className={buttonClass("primary", "sm")}
                >
                  See {done.length === 1 ? "it" : "them"}
                </IntentLink>
              ) : null}
              {busy ? null : (
                <button
                  type="button"
                  aria-label="Close"
                  onClick={() => {
                    clearCompleted();
                    forgetThumbs();
                  }}
                  className="flex size-9 shrink-0 items-center justify-center rounded-full text-ink-2 hover:bg-hover hover:text-ink"
                >
                  <IconX size={16} stroke={2.5} />
                </button>
              )}
            </div>

            {busy ? (
              <Piles
                waiting={waiting.slice(0, 3)}
                done={done.slice(-4)}
                heidi={heidi}
              />
            ) : null}

            {isMinimized ? null : (
              <div
                ref={list}
                className="max-h-[min(20rem,50dvh)] overflow-y-auto overscroll-contain pb-2"
              >
                <ul>
                  {rows.map((file) => (
                    <Row
                      key={file.id}
                      file={file}
                      online={online}
                      shades={shades}
                      cancelFile={cancelFile}
                      retryFile={retryFile}
                      removeFile={removeFile}
                    />
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
