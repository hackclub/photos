"use client";

import { IconX } from "@tabler/icons-react";
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { IconButton } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";
import { Problem } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { Doodle } from "@/features/faces/components/doodle";
import { type Result, useAction } from "@/hooks/use-action";
import type { MediaItem } from "@/lib/media-types";

const LEAN = [-9, 6, -4, 11, -7, 4, 8, -11, 5];
const PILE = LEAN.length;

/**
 * Hold the button and your photos drop off one by one. Let go and they jump
 * back. Nothing is deleted until the last one is gone.
 */
export function HoldToDelete({
  title,
  busyTitle,
  action,
  seconds,
  photos,
  total = photos.length,
  footer,
  children,
  onConfirm,
  onClose,
}: {
  title: string;
  /** What it says while it's happening. */
  busyTitle: string;
  /** On the button. */
  action: string;
  /** Long enough to change your mind. */
  seconds: number;
  photos: MediaItem[];
  /** How many there are, when not all of them fit in the pile. */
  total?: number;
  footer?: ReactNode;
  children: ReactNode;
  onConfirm: () => Promise<Result>;
  onClose: () => void;
}) {
  const [holding, setHolding] = useState(false);
  /** From 0 to 1, in one step per photo: that's all React needs to know. */
  const [held, setHeld] = useState(0);
  const bar = useRef<HTMLSpanElement>(null);
  const [run, { pending, error, setError }] = useAction(onConfirm);

  const finish = useEffectEvent(async () => {
    setHolding(false);
    await run();
    setHeld(0);
  });
  useEffect(() => {
    if (!holding) return;
    const ms = seconds * 1000;
    const from = performance.now();
    const timer = setInterval(() => {
      const share = (performance.now() - from) / ms;
      setHeld(Math.min(1, Math.floor(share * PILE) / PILE));
      if (share < 1) return;
      clearInterval(timer);
      void finish();
    }, 100);
    const fill = bar.current?.animate(
      { transform: ["scaleX(0)", "scaleX(1)"] },
      { duration: ms, fill: "forwards" },
    );
    return () => {
      clearInterval(timer);
      fill?.cancel();
    };
  }, [holding, seconds]);

  const start = () => {
    setError(null);
    setHolding(true);
  };
  const stop = () => {
    if (!holding) return;
    setHolding(false);
    setHeld(0);
  };
  const pile = photos.filter((photo) => photo.thumbnailUrl).slice(0, PILE);
  const left = pile.length - Math.ceil(held * pile.length);
  const more = total - pile.length;

  return (
    <Modal
      onClose={onClose}
      locked={pending}
      aria-label={title}
      className="items-end sm:items-center sm:p-6"
    >
      <div className="sheet relative flex w-full max-w-md flex-col items-center overflow-hidden rounded-t-[28px] bg-surface px-6 pb-[max(1.5rem,var(--safe-bottom))] pt-14 text-center text-ink shadow-2xl sm:rounded-[28px]">
        {pending ? null : (
          <IconButton
            label="Close"
            onClick={onClose}
            className="absolute right-3 top-3"
          >
            <IconX size={20} stroke={2.5} />
          </IconButton>
        )}
        <div aria-hidden="true" className="relative h-40 w-full">
          {pile.map((photo, i) => {
            const aside =
              (i - (pile.length - 1) / 2) * (pile.length > 5 ? 1.9 : 3);
            return (
              <img
                key={photo.id}
                src={photo.thumbnailUrl ?? undefined}
                alt=""
                data-gone={i >= left || undefined}
                className="drop-off absolute top-2 size-28 rounded-lg object-cover"
                style={
                  {
                    left: `calc(50% - 3.5rem + ${aside}rem)`,
                    "--turn": `${LEAN[i]}deg`,
                  } as CSSProperties
                }
              />
            );
          })}
          {pile.length === 0 ? (
            <Doodle className="mx-auto size-36" mood="oops" />
          ) : more > 0 ? (
            <span className="lettering absolute -bottom-3 right-2 rotate-6 text-2xl">
              +{more.toLocaleString("en-US")}
            </span>
          ) : null}
        </div>
        <h2 className="lettering mt-5 text-balance text-3xl leading-tight">
          {pending ? busyTitle : title}
        </h2>
        <div className="mt-2 max-w-80 text-pretty text-[15px] text-ink-2">
          {children}
        </div>
        <Problem>{error}</Problem>
        {pending ? (
          <Spinner size="lg" className="mt-6" />
        ) : (
          <>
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
                if (event.key !== " " && event.key !== "Enter") return;
                event.preventDefault();
                if (!event.repeat) start();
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
                  ? `Keep holding, ${Math.max(1, Math.ceil((1 - held) * seconds))}`
                  : action}
              </span>
            </button>
            {footer}
          </>
        )}
      </div>
    </Modal>
  );
}
