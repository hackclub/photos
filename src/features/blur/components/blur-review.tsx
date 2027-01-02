"use client";

import { IconCheck, IconPlus, IconX } from "@tabler/icons-react";
import {
  type PointerEvent,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { Button, IconButton } from "@/components/ui/button";
import { Problem } from "@/components/ui/field";
import { EmptyState } from "@/components/ui/page";
import { Spinner } from "@/components/ui/spinner";
import type { BlurRequest } from "@/features/admin/queries";
import { approveBlur, rejectBlur } from "@/features/blur/actions";
import type { BlurRect } from "@/features/blur/drafts";
import { suggestIntensity } from "@/features/blur/lib/intensity";
import { between, clamp, type Point } from "@/features/blur/lib/spots";
import { useAction } from "@/hooks/use-action";
import { useQuery } from "@/hooks/use-query";
import { cn } from "@/lib/cn";
import { formatDay } from "@/lib/time";
import { getUserDisplayName } from "@/lib/user-display";

const SOURCES = {
  manual: null,
  face: "Face match",
  automatic_face: "Automatic face match",
};
/** A drag that's smaller than this was a click. */
const SMALLEST = 0.01;
const [LEAST, MOST, STEP] = [2, 20, 1];

/** What people asked to have blurred, and a closer look at one of them. */
export function BlurReview({ requests }: { requests: BlurRequest[] }) {
  const [index, setIndex] = useState(0);
  const at = Math.min(index, requests.length - 1);
  const request = requests[at];
  if (!request) {
    return (
      <div className="rounded-panel bg-surface">
        <EmptyState title="No blur requests" />
      </div>
    );
  }
  const go = (step: number) =>
    setIndex(clamp(at + step, 0, requests.length - 1));
  return (
    <div className="grid gap-4 lg:grid-cols-[20rem_1fr]">
      <ul className="space-y-1 lg:max-h-[calc(100dvh-10rem)] lg:overflow-y-auto">
        {requests.map((one, i) => (
          <li key={one.id}>
            <button
              type="button"
              aria-current={i === at || undefined}
              onClick={() => setIndex(i)}
              className="flex w-full items-center gap-3 rounded-panel p-3 text-left text-[13px] text-ink-2 transition-colors hover:bg-surface aria-[current]:bg-raised"
            >
              <Preview request={one} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-ink">
                  {one.media.filename}
                </span>
                <span className="block truncate">
                  {getUserDisplayName(one.requester)},{" "}
                  {formatDay(one.createdAt)}
                </span>
                {SOURCES[one.source] ? (
                  <span>{SOURCES[one.source]}</span>
                ) : null}
              </span>
              <span
                className={cn(
                  "capitalize",
                  one.status === "pending" && "text-ink",
                )}
              >
                {one.status}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {request.status === "pending" ? (
        <Reviewer
          key={request.id}
          request={request}
          onGo={go}
          onDone={() => go(1)}
        />
      ) : (
        <div className="rounded-panel bg-surface">
          <EmptyState title={`This one was ${request.status}`} />
        </div>
      )}
    </div>
  );
}

/** Zoomed in on the face, when we know where it is. */
function Preview({
  request: { media, source, regions },
}: {
  request: BlurRequest;
}) {
  const face = source === "manual" ? null : regions[0];
  const middle = face && {
    objectPosition: `${(face.x + face.width / 2) * 100}% ${(face.y + face.height / 2) * 100}%`,
    transform: "scale(2.2)",
  };
  return (
    <span className="size-14 shrink-0 overflow-hidden rounded-ctl bg-raised">
      <img
        src={`/media/${media.id}/thumbnail?size=sm`}
        alt=""
        loading="lazy"
        className="size-full object-cover"
        style={middle ?? undefined}
      />
    </span>
  );
}

function Reviewer({
  request,
  onGo,
  onDone,
}: {
  request: BlurRequest;
  onGo: (step: number) => void;
  onDone: () => void;
}) {
  const images = useQuery("blurRequestImages", request.id);
  const [regions, setRegions] = useState<BlurRect[]>(request.regions);
  const [picked, setPicked] = useState(0);
  const [size, setSize] = useState({
    width: request.media.width ?? 0,
    height: request.media.height ?? 0,
  });
  /** What you picked yourself. */
  const [chosen, setChosen] = useState<number | null>(null);
  const suggested = suggestIntensity(regions, size);
  const intensity = chosen ?? suggested;

  const [approve, approving] = useAction(
    () => approveBlur(request.id, { regions, intensity }),
    { onSuccess: onDone },
  );
  const [reject, rejecting] = useAction(() => rejectBlur(request.id), {
    onSuccess: onDone,
  });
  const busy = approving.pending || rejecting.pending;
  const canApprove = !busy && regions.length > 0 && images.data !== null;

  const remove = (index: number) => {
    setRegions(regions.filter((_, i) => i !== index));
    setPicked(Math.max(0, index - 1));
  };
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const target = event.target as Element;
    if (busy || event.metaKey || event.ctrlKey) return;
    if (target.closest("input:not([type=range]), textarea, dialog")) return;
    const step = { "=": STEP, "+": STEP, "-": -STEP }[event.key];
    if (event.key === "a" && canApprove) void approve();
    else if (event.key === "r") void reject();
    else if (step) setChosen(clamp(intensity + step, LEAST, MOST));
    else if (event.key === "Backspace" || event.key === "Delete") {
      remove(picked);
    } else if (event.key === "ArrowRight") onGo(1);
    else if (event.key === "ArrowLeft") onGo(-1);
    else if (Number(event.key) > 0 && regions[Number(event.key) - 1]) {
      setPicked(Number(event.key) - 1);
    }
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);

  return (
    <section className="rounded-panel bg-surface p-4">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-xl text-sm text-ink-2">
          <h2 className="lettering text-2xl leading-tight text-ink">
            {SOURCES[request.source] ? "Is that really them?" : "Blur this?"}
          </h2>
          <p>
            Drag over the photo to add a spot, or move the ones that are there.
            Keys: A approves, R rejects, arrows go on, 1 to 9 pick a spot,
            Backspace removes it, + and - change how blurry it is.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            onClick={() => reject()}
            disabled={busy}
            pending={rejecting.pending && "Rejecting"}
          >
            <IconX size={16} stroke={2} />
            Reject
          </Button>
          <Button
            variant="primary"
            onClick={() => approve()}
            disabled={!canApprove}
            pending={approving.pending && "Approving"}
          >
            <IconCheck size={16} stroke={2} />
            Approve
          </Button>
        </div>
      </div>
      <Problem className="mb-3">
        {approving.error ?? rejecting.error ?? images.error}
      </Problem>
      <div className="grid gap-4 xl:grid-cols-[1fr_16rem]">
        {images.data ? (
          <SpotEditor
            src={images.data.original}
            spots={regions}
            picked={picked}
            intensity={intensity}
            onPick={setPicked}
            onChange={setRegions}
            onSize={(width, height) => setSize({ width, height })}
          />
        ) : images.loading ? (
          <div className="flex h-80 items-center justify-center">
            <Spinner size="lg" />
          </div>
        ) : null}
        <aside className="space-y-4 text-sm text-ink-2">
          <label className="block">
            <span className="flex justify-between font-semibold text-ink">
              How blurry <span className="tabular-nums">{intensity}</span>
            </span>
            <input
              type="range"
              min={LEAST}
              max={MOST}
              step={STEP}
              value={intensity}
              onChange={(event) => setChosen(event.target.valueAsNumber)}
              className="w-full accent-accent"
            />
            {chosen === null ? (
              "Our guess for this photo."
            ) : (
              <button
                type="button"
                onClick={() => setChosen(null)}
                className="underline hover:text-ink"
              >
                Back to our guess, {suggested}
              </button>
            )}
          </label>
          <ul className="space-y-1">
            {regions.map((spot, index) => (
              <li
                key={`${spot.x}-${spot.y}-${spot.width}`}
                className={cn(
                  "flex items-center rounded-ctl pl-3",
                  index === picked && "bg-raised text-ink",
                )}
              >
                <button
                  type="button"
                  onClick={() => setPicked(index)}
                  className="h-10 flex-1 text-left"
                >
                  Spot {index + 1}
                </button>
                <IconButton
                  label={`Remove spot ${index + 1}`}
                  onClick={() => remove(index)}
                  className="hover:text-danger"
                >
                  <IconX size={15} stroke={2.5} />
                </IconButton>
              </li>
            ))}
          </ul>
          {regions.length === 0 ? (
            <p>No spots left. Drag over the photo to add one.</p>
          ) : null}
        </aside>
      </div>
    </section>
  );
}

function SpotEditor({
  src,
  spots,
  picked,
  intensity,
  onPick,
  onChange,
  onSize,
}: {
  src: string;
  spots: BlurRect[];
  picked: number;
  intensity: number;
  onPick: (index: number) => void;
  onChange: (spots: BlurRect[]) => void;
  onSize: (width: number, height: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  /** Dragging out a new one from a corner, or moving the one you grabbed. */
  const held = useRef<{ from: Point } | { index: number; grip: Point } | null>(
    null,
  );
  const [draft, setDraft] = useState<BlurRect | null>(null);
  const pointAt = (event: PointerEvent): Point => {
    const rect = box.current?.getBoundingClientRect() ?? new DOMRect();
    return {
      x: clamp((event.clientX - rect.x) / rect.width),
      y: clamp((event.clientY - rect.y) / rect.height),
    };
  };
  const onMove = (event: PointerEvent) => {
    const at = pointAt(event);
    const now = held.current;
    if (!now) return;
    if ("from" in now) return setDraft(between(now.from, at));
    onChange(
      spots.map((spot, index) =>
        index === now.index
          ? {
              ...spot,
              x: clamp(at.x - now.grip.x, 0, 1 - spot.width),
              y: clamp(at.y - now.grip.y, 0, 1 - spot.height),
            }
          : spot,
      ),
    );
  };
  const onUp = () => {
    held.current = null;
    setDraft(null);
    if (!draft || draft.width < SMALLEST || draft.height < SMALLEST) return;
    onChange([...spots, draft]);
    onPick(spots.length);
  };
  return (
    <div
      ref={box}
      className="relative touch-none select-none self-start overflow-hidden rounded-ctl bg-raised"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        const at = pointAt(event);
        const name = (event.target as HTMLElement).dataset.spot;
        if (name === undefined) {
          held.current = { from: at };
          return;
        }
        const index = Number(name);
        const spot = spots[index];
        if (!spot) return;
        onPick(index);
        held.current = { index, grip: { x: at.x - spot.x, y: at.y - spot.y } };
      }}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      <img
        src={src}
        alt=""
        draggable={false}
        onLoad={({ currentTarget }) =>
          onSize(currentTarget.naturalWidth, currentTarget.naturalHeight)
        }
        className="block w-full"
      />
      {[...spots, ...(draft ? [draft] : [])].map((spot, index) => (
        <span
          key={`${index + 1}`}
          data-spot={index}
          className={cn(
            "absolute border-2 text-[10px] font-bold",
            index === picked ? "border-accent" : "border-white/80",
          )}
          style={{
            left: `${spot.x * 100}%`,
            top: `${spot.y * 100}%`,
            width: `${spot.width * 100}%`,
            height: `${spot.height * 100}%`,
            backdropFilter: `blur(${Math.max(4, intensity / 2)}px)`,
          }}
        >
          <span className="pointer-events-none absolute -left-2 -top-2 rounded-full bg-accent px-1.5 py-0.5 text-white">
            {index + 1}
          </span>
        </span>
      ))}
      <p className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-1 rounded-full bg-black/75 px-3 py-1 text-xs font-medium text-ink">
        <IconPlus size={12} stroke={2.5} />
        Drag to add a spot
      </p>
    </div>
  );
}
