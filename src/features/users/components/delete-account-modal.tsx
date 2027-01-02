"use client";
import { IconX } from "@tabler/icons-react";
import {
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Doodle } from "@/features/faces/components/doodle";
import { IconButton } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/loading-spinner";
import type { MediaItem } from "@/lib/media-types";

const LEAN = [-9, 6, -4, 11, -7, 4, 8, -11, 5];

/**
 * Hold the button and your photos drop off one by one. Let go and they jump
 * back. Nothing is deleted until the last one is gone.
 */
export function HoldToDelete({
  isOpen,
  onClose,
  onConfirm,
  uploads = [],
  total = uploads.length,
  title,
  busyTitle,
  action,
  seconds,
  children,
  footer,
}: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  /** What it says while it's happening. */
  busyTitle: string;
  /** On the button. */
  action: string;
  /** Long enough to change your mind. */
  seconds: number;
  children: ReactNode;
  footer?: ReactNode;
  /** How many there are, when not all of them fit in the pile. */
  total?: number;
  /** Resolves to what went wrong, if anything did. */
  onConfirm: () => Promise<string | null>;
  uploads?: MediaItem[];
}) {
  const HOLD = seconds * 1000;
  const [held, setHeld] = useState(0);
  const [holding, setHolding] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const photos = uploads.filter((item) => item.thumbnailUrl).slice(0, 9);

  const finish = useEffectEvent(async () => {
    setHolding(false);
    setDeleting(true);
    setError(await onConfirm());
    setDeleting(false);
    setHeld(0);
  });
  useEffect(() => {
    if (!isOpen) {
      setHolding(false);
      setHeld(0);
      setError(null);
    }
  }, [isOpen]);
  useEffect(() => {
    if (!holding) return;
    const from = performance.now();
    // One step per photo is all React needs to know.
    const steps = 9;
    const timer = setInterval(() => {
      const share = (performance.now() - from) / HOLD;
      setHeld(Math.min(1, Math.floor(share * steps) / steps));
      if (share >= 1) {
        clearInterval(timer);
        void finish();
      }
    }, 100);
    const fill = bar.current?.animate(
      [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }],
      { duration: HOLD, fill: "forwards" },
    );
    return () => {
      clearInterval(timer);
      fill?.cancel();
    };
  }, [holding, HOLD]);

  if (!isOpen) return null;
  const start = () => {
    if (deleting) return;
    setError(null);
    setHolding(true);
  };
  const stop = () => {
    if (!holding) return;
    setHolding(false);
    setHeld(0);
  };
  const gone = Math.ceil(held * photos.length);
  const more = total - photos.length;
  return createPortal(
    <div className="fixed inset-0 z-[110] flex items-end justify-center sm:items-center sm:p-6">
      <button
        type="button"
        aria-label="Close"
        tabIndex={-1}
        disabled={deleting}
        className="scrim absolute inset-0 bg-black/75"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="sheet relative flex w-full max-w-md flex-col items-center overflow-hidden rounded-t-[28px] bg-surface px-6 pb-[max(1.5rem,var(--safe-bottom))] pt-14 text-center text-ink shadow-2xl sm:rounded-[28px]"
      >
        {deleting ? null : (
          <IconButton
            label="Close"
            onClick={onClose}
            className="absolute right-3 top-3"
          >
            <IconX size={20} stroke={2.5} />
          </IconButton>
        )}
        <div aria-hidden="true" className="relative h-40 w-full">
          {photos.length ? (
            photos.map((photo, i) => (
              <img
                key={photo.id}
                src={photo.thumbnailUrl ?? undefined}
                alt=""
                data-gone={i >= photos.length - gone || undefined}
                className="drop-off absolute top-2 size-28 rounded-lg object-cover"
                style={{
                  left: `calc(50% - 3.5rem + ${(i - (photos.length - 1) / 2) * (photos.length > 5 ? 1.9 : 3)}rem)`,
                  ["--turn" as string]: `${LEAN[i]}deg`,
                }}
              />
            ))
          ) : (
            <Doodle className="mx-auto size-36" mood="oops" />
          )}
          {photos.length && more > 0 ? (
            <span className="lettering absolute -bottom-3 right-2 rotate-6 text-2xl">
              +{more.toLocaleString("en-US")}
            </span>
          ) : null}
        </div>
        <h2 className="lettering mt-5 text-balance text-3xl leading-tight">
          {deleting ? busyTitle : title}
        </h2>
        <div className="mt-2 max-w-80 text-pretty text-[15px] text-ink-2">
          {children}
        </div>
        {error ? (
          <p role="alert" className="mt-3 text-sm text-danger">
            {error}
          </p>
        ) : null}
        {deleting ? (
          <LoadingSpinner size="lg" className="mt-6" />
        ) : (
          <button
            type="button"
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              start();
            }}
            onPointerUp={stop}
            onPointerCancel={stop}
            onContextMenu={(event) => event.preventDefault()}
            onKeyDown={(event) => {
              if (event.repeat || (event.key !== " " && event.key !== "Enter"))
                return;
              event.preventDefault();
              start();
            }}
            onKeyUp={stop}
            onBlur={stop}
            className="relative mt-6 h-14 w-full touch-none select-none overflow-hidden rounded-full bg-raised text-base font-semibold transition-transform duration-200 ease-snap jiggly:active:scale-[0.97]"
          >
            <span
              ref={bar}
              className="absolute inset-0 origin-left bg-accent [transform:scaleX(0)]"
            />
            <span className="relative">
              {holding
                ? `Keep holding, ${Math.max(1, Math.ceil((1 - held) * (HOLD / 1000)))}`
                : action}
            </span>
          </button>
        )}
        {deleting ? null : footer}
      </div>
    </div>,
    document.body,
  );
}

export default function DeleteAccountModal(props: {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => Promise<string | null>;
  uploads?: MediaItem[];
}) {
  return (
    <HoldToDelete
      {...props}
      title="Delete your account?"
      busyTitle="Deleting everything"
      action="Hold to delete it all"
      seconds={8}
    >
      Your photos, comments, likes and profile all go. Nobody can get them back,
      not even us.
    </HoldToDelete>
  );
}
