"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useConstrainedImages } from "@/components/providers/ImageBudgetProvider";
import { cn } from "@/lib/cn";

/**
 * Sources that have fully loaded in this tab. A tile that is re-mounted by the
 * virtualized grid renders instantly instead of fading in from nothing again.
 */
const loaded = new Set<string>();
const MAX_RETRIES = 4;
/** Photos in the server's HTML show up on their own, before any of this runs. */
const served = typeof window === "undefined" ? "" : undefined;

function withRetry(src: string, attempt: number) {
  if (attempt === 0) return src;
  return `${src}${src.includes("?") ? "&" : "?"}r=${attempt}`;
}

/**
 * One photo. Walls mount hundreds of these while you scroll, so it's two
 * elements, and React has nothing to do when the picture arrives.
 */
export function Photo({
  src,
  alt,
  eager = false,
  className,
  color,
  blurDataURL,
  largeSrc,
  sizes,
}: {
  src: string | null | undefined;
  alt: string;
  eager?: boolean;
  className?: string;
  /** Average colour shown until the image has loaded. */
  color?: string | null;
  /** Tiny inline preview supplied by the server, not another network request. */
  blurDataURL?: string | null;
  /** 720px candidate; src is the 320px candidate. */
  largeSrc?: string | null;
  sizes?: string;
}) {
  const constrained = useConstrainedImages();
  const responsive = largeSrc && !constrained;
  const [trouble, setTrouble] = useState({ src, attempt: 0, failed: false });
  const { attempt, failed } =
    trouble.src === src ? trouble : { attempt: 0, failed: false };
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const attach = useCallback(
    (node: HTMLImageElement | null) => {
      if (!node || !src) return;
      const asked = performance.now();
      const done = () => {
        loaded.add(src);
        node.style.opacity = "";
        const frame = node.parentElement;
        if (frame) frame.style.backgroundImage = "none";
      };
      // Images served from the HTTP cache can finish before this.
      if (node.complete && node.naturalWidth > 0) return done();
      if (!loaded.has(src) && node.dataset.served === undefined) {
        node.style.opacity = "0";
      }
      const arrived = () => {
        const hidden = node.style.opacity === "0";
        done();
        // Only fade if there was something to wait for.
        if (hidden && performance.now() - asked > 140) {
          node.animate([{ opacity: 0 }, { opacity: 1 }], 200);
        }
      };
      node.addEventListener("load", arrived, { once: true });
      return () => node.removeEventListener("load", arrived);
    },
    [src],
  );

  const handleError = () => {
    if (attempt >= MAX_RETRIES) {
      setTrouble({ src, attempt, failed: true });
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(
      () => setTrouble({ src, attempt: attempt + 1, failed: false }),
      400 * 2 ** attempt,
    );
  };

  return (
    <div
      className={cn("relative overflow-hidden bg-raised", className)}
      style={{
        backgroundColor: color ?? undefined,
        // Ten pixels stretched over a tile are soft already, no blur needed.
        backgroundImage: blurDataURL ? `url("${blurDataURL}")` : undefined,
        backgroundSize: blurDataURL ? "cover" : undefined,
        backgroundPosition: blurDataURL ? "center" : undefined,
      }}
    >
      {src && !failed ? (
        <img
          key={`${src}${attempt}`}
          ref={attach}
          data-served={served}
          suppressHydrationWarning
          // Before src: the browser starts on that right away.
          loading={eager ? "eager" : "lazy"}
          fetchPriority={eager ? "high" : "auto"}
          decoding="async"
          sizes={responsive ? (sizes ?? "320px") : undefined}
          srcSet={
            responsive
              ? `${withRetry(src, attempt)} 320w, ${withRetry(largeSrc, attempt)} 720w`
              : undefined
          }
          src={withRetry(src, attempt)}
          alt={alt}
          draggable={false}
          onError={handleError}
          className="absolute inset-0 size-full select-none object-cover"
        />
      ) : null}
      {failed ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            setTrouble({ src, attempt: 0, failed: false });
          }}
          className="absolute inset-0 flex items-center justify-center text-[13px] text-ink-2 hover:text-ink-2"
        >
          Tap to retry
        </button>
      ) : null}
    </div>
  );
}
