"use client";

import {
  IconCheck,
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
  useRef,
  useState,
} from "react";
import { quirk } from "@/components/motion/flights";
import { IconButton } from "@/components/ui/button";
import { Heidi } from "@/components/ui/heidi";
import { useThumb } from "@/features/gallery/lib/thumbs";
import {
  hideUpload,
  isBusy,
  progressOf,
  retryUpload,
  stopUpload,
  type Upload,
} from "@/features/uploads/lib/queue";
import { cn } from "@/lib/cn";
import { formatBytes } from "@/lib/format";

const PRINT = 46;
const HEIDI = 66;

export function Face({ upload, wanted }: { upload: Upload; wanted?: boolean }) {
  const thumb = useThumb(upload.preview, wanted);
  const Icon = upload.file.type.startsWith("video/") ? IconVideo : IconPhoto;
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

/**
 * Everything that moves with the uploads is drawn here, once a frame, straight
 * onto the elements. React only hears about it when a photo is done.
 */
export function useUploadMotion(uploads: readonly Upload[], busy: boolean) {
  const heidi = useRef<HTMLDivElement>(null);
  const shades = useRef(new Map<string, HTMLElement>());
  const latest = useRef(uploads);
  useLayoutEffect(() => {
    latest.current = uploads;
  }, [uploads]);
  useEffect(() => {
    if (!busy) return;
    const seen = new Map<string, number>();
    let shown = 0;
    let before = performance.now();
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const ease = 1 - Math.exp(-Math.min(100, now - before) / 260);
      before = now;
      let size = 0;
      let sent = 0;
      for (const upload of latest.current) {
        if (!isBusy(upload) && upload.status !== "done") continue;
        size += upload.file.size;
        sent += upload.file.size * progressOf(upload.id);
      }
      // Runs to where the upload is; never back when photos are added.
      const ahead = (size ? sent / size : 0) - shown;
      if (heidi.current && ahead > 0.0004) {
        shown += ahead * ease;
        heidi.current.style.transform = `translateX(calc(${(shown * 100).toFixed(2)}% - ${(shown * HEIDI).toFixed(1)}px))`;
      }
      for (const [id, shade] of shades.current) {
        const was = seen.get(id) ?? 0;
        const next = was + (progressOf(id) - was) * ease;
        if (Math.abs(next - was) < 0.0008) continue;
        seen.set(id, next);
        shade.style.transform = `scaleY(${(1 - next).toFixed(3)})`;
      }
    };
    let frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [busy]);
  return { heidi, shades };
}

/**
 * Photos wait in the left pile. Heidi runs across, and each one that's done
 * hops over to the right pile.
 */
export function Piles({
  waiting,
  done,
  heidi,
}: {
  waiting: readonly Upload[];
  done: readonly Upload[];
  heidi: RefObject<HTMLDivElement | null>;
}) {
  // Bottom of each pile first.
  const prints = [
    ...waiting.map((upload, i) => ({ upload, over: false, z: 10 - i })),
    ...done.map((upload, i) => ({ upload, over: true, z: 20 + i })),
  ];
  return (
    <div aria-hidden="true" className="@container relative mx-4 mb-3.5 h-13">
      {prints.map(({ upload, over, z }) => (
        <div
          key={upload.id}
          className="carried absolute left-0 top-0.5"
          style={{
            zIndex: z,
            transform: `translateX(${over ? `calc(100cqw - ${PRINT}px)` : "0px"}) rotate(${quirk(upload.id) * 13}deg)`,
          }}
        >
          <div
            data-over={over || undefined}
            className="carried-hop flex items-center justify-center overflow-hidden rounded-md bg-hover text-ink-2 shadow-[0_2px_8px_rgb(0_0_0/0.5)]"
            style={{ width: PRINT, height: PRINT }}
          >
            <Face upload={upload} />
          </div>
        </div>
      ))}
      <div
        className="absolute bottom-1 h-12 overflow-hidden"
        style={{ left: PRINT + 6, right: PRINT + 6 }}
      >
        <div ref={heidi} className="absolute bottom-0 left-0 w-full">
          <Heidi width={HEIDI} height={37} className="max-w-none" />
        </div>
      </div>
    </div>
  );
}

const STATUS: Record<Upload["status"], string> = {
  waiting: "Up next",
  sending: "Uploading",
  saving: "Almost done",
  done: "Done",
  duplicate: "Already in the album",
  stopped: "Stopped",
  failed: "Didn't go through",
};

export const Row = memo(function Row({
  upload,
  online,
  shades,
}: {
  upload: Upload;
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

  const { id, file, status } = upload;
  const busy = isBusy(upload);
  const failed = status === "failed" || status === "stopped";
  const text =
    status === "waiting" && !online
      ? "Waiting for internet"
      : upload.converting
        ? "Getting it ready"
        : (upload.error ?? STATUS[status]);
  const small = "size-8 hover:bg-hover";
  return (
    <li
      ref={row}
      className="flex items-center gap-3 px-4 py-1.5 [contain-intrinsic-size:auto_3.5rem] [content-visibility:auto]"
    >
      <div className="relative flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-md bg-hover text-ink-2">
        <Face upload={upload} wanted={seen} />
        {/* The photo comes out of the dark as it goes up. */}
        {busy ? (
          <span
            ref={(node) => {
              if (node) shades.current.set(id, node);
              return () => void shades.current.delete(id);
            }}
            className="absolute inset-0 origin-top bg-black/70"
          />
        ) : null}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-ink">{file.name}</p>
        <p
          className={cn(
            "flex items-center gap-1 truncate text-[13px]",
            status === "failed" ? "text-danger" : "text-ink-2",
          )}
        >
          {status === "done" ? <IconCheck size={14} stroke={3} /> : null}
          {text}
          {busy ? `, ${formatBytes(file.size, 1)}` : null}
        </p>
      </div>
      {failed && !upload.broken ? (
        <IconButton
          label="Try again"
          onClick={() => retryUpload(id)}
          className={small}
        >
          <IconRefresh size={16} stroke={2.5} />
        </IconButton>
      ) : null}
      <IconButton
        label={busy ? "Stop" : "Hide"}
        onClick={() => (busy ? stopUpload(id) : hideUpload(id))}
        className={small}
      >
        <IconX size={16} stroke={2.5} />
      </IconButton>
    </li>
  );
});
