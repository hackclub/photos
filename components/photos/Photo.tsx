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

function withRetry(src: string, attempt: number) {
  if (attempt === 0) return src;
  return `${src}${src.includes("?") ? "&" : "?"}r=${attempt}`;
}

export function Photo({
  src,
  alt,
  eager = false,
  className,
  imgClassName,
  fit = "cover",
  color,
  blurDataURL,
  largeSrc,
  sizes,
  onReady,
}: {
  src: string | null | undefined;
  alt: string;
  eager?: boolean;
  className?: string;
  imgClassName?: string;
  fit?: "cover" | "contain";
  /** Average colour shown until the image has loaded. */
  color?: string | null;
  /** Tiny inline preview supplied by the server, not another network request. */
  blurDataURL?: string | null;
  /** 720px candidate; src is the 320px candidate. */
  largeSrc?: string | null;
  sizes?: string;
  onReady?: () => void;
}) {
  const constrained = useConstrainedImages();
  const responsive = largeSrc && !constrained;
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(() => (src ? loaded.has(src) : false));
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on source change
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    setAttempt(0);
    setFailed(false);
    setReady(src ? loaded.has(src) : false);
  }, [src]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const markReady = useCallback(() => {
    if (src) loaded.add(src);
    setReady(true);
    setFailed(false);
    onReady?.();
  }, [src, onReady]);

  // Images served from the HTTP cache can finish before React attaches onLoad.
  const attach = useCallback(
    (node: HTMLImageElement | null) => {
      imgRef.current = node;
      if (node?.complete && node.naturalWidth > 0) markReady();
    },
    [markReady],
  );

  const handleError = useCallback(() => {
    if (attempt >= MAX_RETRIES) {
      setFailed(true);
      return;
    }
    timer.current = setTimeout(
      () => setAttempt((n) => n + 1),
      400 * 2 ** attempt,
    );
  }, [attempt]);

  return (
    <div
      className={cn("relative overflow-hidden bg-raised", className)}
      style={color ? { backgroundColor: color } : undefined}
    >
      {blurDataURL && !ready ? (
        <img
          src={blurDataURL}
          alt=""
          aria-hidden="true"
          draggable={false}
          className={cn(
            "pointer-events-none absolute inset-0 size-full select-none blur-md",
            fit === "cover" ? "scale-110 object-cover" : "object-contain",
          )}
        />
      ) : null}
      {src && !failed ? (
        // biome-ignore lint/performance/noImgElement: a plain <img> is what we want here
        <img
          key={attempt}
          ref={attach}
          src={withRetry(src, attempt)}
          srcSet={
            responsive
              ? `${withRetry(src, attempt)} 320w, ${withRetry(largeSrc, attempt)} 720w`
              : undefined
          }
          sizes={responsive ? (sizes ?? "320px") : undefined}
          alt={alt}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          fetchPriority={eager ? "high" : "auto"}
          draggable={false}
          onLoad={markReady}
          onError={handleError}
          className={cn(
            "absolute inset-0 size-full select-none",
            fit === "cover" ? "object-cover" : "object-contain",
            "transition-opacity duration-200",
            ready ? "opacity-100" : "opacity-0",
            imgClassName,
          )}
        />
      ) : null}
      {failed ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            setFailed(false);
            setAttempt(0);
          }}
          className="absolute inset-0 flex items-center justify-center text-[11px] text-ink-3 hover:text-ink-2"
        >
          Tap to retry
        </button>
      ) : null}
    </div>
  );
}
