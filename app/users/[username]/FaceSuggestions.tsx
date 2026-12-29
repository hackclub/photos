"use client";

import Link from "next/link";
import {
  type PointerEvent,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import type { getMyFaceSuggestions } from "@/app/actions/face-suggestions";
import {
  confirmFaceSuggestion,
  rejectFaceSuggestion,
} from "@/app/actions/mentions";
import { Doodle } from "@/components/face/Doodle";
import { still } from "@/components/motion/flights";
import { Button } from "@/components/ui/kit";
import { plainError } from "@/lib/plain-error";

export type PendingFaceSuggestion = Awaited<
  ReturnType<typeof getMyFaceSuggestions>
>[number];

/** How far you have to pull a photo before it counts. */
const FAR = 90;

/**
 * A pile of photos that might be you. Throw each one: right if it's you, left
 * if it isn't. Buttons, arrow keys and swiping all do the same thing.
 */
export function FaceSuggestions({
  items,
  onReviewed,
}: {
  items: PendingFaceSuggestion[];
  onReviewed: (id: string) => void;
}) {
  const [thrown, setThrown] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; at: number } | null>(null);
  const moved = useRef(false);
  /** Answered with an arrow key: the next one is simply there. */
  const [keyed, setKeyed] = useState(false);
  const left = items.filter((item) => !thrown.has(item.id));
  const current = left[0];

  async function review(me: boolean, byKey = false) {
    if (!current) return;
    const { id } = current;
    setKeyed(byKey);
    if (!byKey) toss(top.current, me ? 1 : -1);
    setError(null);
    setThrown((all) => new Set(all).add(id));
    const failed = (message?: string) => {
      setThrown((all) => {
        const next = new Set(all);
        next.delete(id);
        return next;
      });
      setError(plainError(message));
    };
    try {
      const result = me
        ? await confirmFaceSuggestion(id)
        : await rejectFaceSuggestion(id);
      if (result.success) onReviewed(id);
      else failed(result.error);
    } catch {
      failed();
    }
  }
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if ((event.target as HTMLElement).closest?.("input, textarea")) return;
    if (event.key === "ArrowRight") void review(true, true);
    if (event.key === "ArrowLeft") void review(false, true);
  });
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!current)
    return (
      <div className="flex flex-col items-center px-6 py-12 text-center">
        <Doodle className="size-36" mood={thrown.size ? "happy" : "hi"} />
        <p className="lettering mt-5 text-3xl text-ink">
          {thrown.size ? "That's all of them!" : "Nothing to check"}
        </p>
        <p className="mt-1 text-[15px] text-ink-2">
          When we think we've spotted you, you'll see it here.
        </p>
      </div>
    );

  const pull = (dx: number, dy: number, live: boolean) => {
    const node = top.current;
    if (!node) return;
    node.style.transition = live ? "none" : "";
    node.style.transform = live
      ? `translate3d(${dx}px, ${dy * 0.4}px, 0) rotate(${dx * 0.05}deg)`
      : "";
  };
  const release = (event: PointerEvent) => {
    const from = drag.current;
    drag.current = null;
    if (!from) return;
    const dx = event.clientX - from.x;
    const speed = dx / Math.max(1, event.timeStamp - from.at);
    if (Math.abs(dx) > FAR || (Math.abs(speed) > 0.6 && Math.abs(dx) > 25)) {
      void review(dx > 0);
    } else pull(0, 0, false);
  };

  return (
    <section
      className="flex flex-col items-center overflow-x-clip px-4 pb-12 pt-2"
      aria-label="Photos that might be you"
    >
      <h2 className="lettering text-3xl text-ink">Is this you?</h2>
      <p className="mt-1 text-sm text-ink-2">
        {error ? (
          <span role="alert" className="text-danger">
            {error}
          </span>
        ) : (
          current.album
        )}
      </p>
      <div className="relative mt-5 h-[min(52dvh,30rem)] w-full max-w-2xl">
        {left
          .slice(0, 3)
          .reverse()
          .map((item) => {
            const depth = left.indexOf(item);
            const first = depth === 0;
            const ratio = (item.width || 3) / (item.height || 2);
            return (
              <div
                key={item.id}
                ref={first ? top : undefined}
                data-depth={depth}
                className={`deck-card ${keyed ? "!transition-none" : ""} absolute inset-0 flex touch-pan-y items-center justify-center`}
                onPointerDown={(event) => {
                  if (!first || event.button) return;
                  drag.current = {
                    x: event.clientX,
                    y: event.clientY,
                    at: event.timeStamp,
                  };
                  moved.current = false;
                  event.currentTarget.setPointerCapture(event.pointerId);
                }}
                onPointerMove={(event) => {
                  if (!first || !drag.current) return;
                  const dx = event.clientX - drag.current.x;
                  if (Math.abs(dx) > 4) moved.current = true;
                  pull(dx, event.clientY - drag.current.y, true);
                }}
                onPointerUp={release}
                onPointerCancel={() => {
                  drag.current = null;
                  pull(0, 0, false);
                }}
              >
                <img
                  src={`/media/${item.mediaId}/thumbnail?size=lg`}
                  alt={first ? `From ${item.album}` : ""}
                  draggable={false}
                  className="cursor-grab select-none rounded-xl bg-raised object-cover active:cursor-grabbing"
                  style={{
                    aspectRatio: ratio,
                    width: `min(100%, ${ratio} * min(52dvh, 30rem))`,
                  }}
                />
              </div>
            );
          })}
      </div>
      <div className="mt-6 flex gap-3">
        <Button size="lg" onClick={() => void review(false)}>
          Not me
        </Button>
        <Button size="lg" variant="primary" onClick={() => void review(true)}>
          That's me!
        </Button>
      </div>
      <p className="mt-4 text-sm text-ink-3">
        {left.length > 1 ? `${left.length - 1} more. ` : null}
        <Link
          href={`/events/${current.slug}?photo=${current.mediaId}`}
          className="font-semibold text-ink-2 hover:text-ink"
        >
          See it in the album
        </Link>
      </p>
    </section>
  );
}

/** Sends a copy flying, so the next photo is ready straight away. */
function toss(card: HTMLElement | null, way: 1 | -1) {
  const picture = card?.querySelector("img");
  if (!card || !picture || still()) return;
  const spot = picture.getBoundingClientRect();
  const copy = picture.cloneNode() as HTMLImageElement;
  copy.className = "";
  copy.alt = "";
  copy.style.cssText = `position:fixed;z-index:60;pointer-events:none;border-radius:12px;left:0;top:0;width:${picture.offsetWidth}px;height:${picture.offsetHeight}px;will-change:transform`;
  document.body.append(copy);
  const x = spot.x + (spot.width - picture.offsetWidth) / 2;
  const y = spot.y + (spot.height - picture.offsetHeight) / 2;
  copy.animate(
    [
      { transform: `translate3d(${x}px, ${y}px, 0)` },
      {
        transform: `translate3d(${x + way * window.innerWidth * 0.85}px, ${y - (way > 0 ? 160 : -120)}px, 0) rotate(${way * 38}deg)`,
      },
    ],
    { duration: 420, easing: "cubic-bezier(0.3, 0.1, 0.7, 0.9)" },
  ).onfinish = () => copy.remove();
}
