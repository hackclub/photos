"use client";

import { IconMapPinFilled } from "@tabler/icons-react";
import { Fragment, useEffect, useRef, useState } from "react";
import { still } from "@/components/motion/flights";
import type { TinyMapRequest } from "@/features/map/lib/tiny-map";
import { cn } from "@/lib/cn";

const CREDITS = [
  ["OpenStreetMap", "https://www.openstreetmap.org/copyright"],
  ["OpenMapTiles", "https://www.openmaptiles.org/"],
  ["OpenFreeMap", "https://openfreemap.org"],
];

let worker: Worker | null = null;
let broken = false;
const waiting = new Map<string, (bitmap: ImageBitmap | null) => void>();

async function onPage(request: TinyMapRequest) {
  const { drawTinyMap } = await import("@/features/map/lib/tiny-map");
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(request.width * request.dpr);
  canvas.height = Math.round(request.height * request.dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  await drawTinyMap(ctx, request);
  return createImageBitmap(canvas);
}

/** Drawn on another thread, so nothing on the page waits for it. */
function draw(request: TinyMapRequest): Promise<ImageBitmap | null> {
  if (broken || typeof OffscreenCanvas === "undefined")
    return onPage(request).catch(() => null);
  if (!worker) {
    worker = new Worker(new URL("../lib/tiny-map.worker.ts", import.meta.url), {
      type: "module",
    });
    worker.onmessage = (
      event: MessageEvent<{ key: string; bitmap: ImageBitmap | null }>,
    ) => {
      waiting.get(event.data.key)?.(event.data.bitmap);
      waiting.delete(event.data.key);
    };
    worker.onerror = () => {
      broken = true;
      for (const done of waiting.values()) done(null);
      waiting.clear();
    };
  }
  return new Promise((resolve) => {
    waiting.set(request.key, resolve);
    worker?.postMessage(request);
  });
}

let count = 0;

/**
 * A small map with a pin in the middle. Give it another place and the map
 * slides over from that direction. Fills its (positioned) parent.
 */
export function TinyMap({
  lat,
  lng,
  zoom = 11.5,
  delay = 0,
  className,
}: {
  lat: number;
  lng: number;
  zoom?: number;
  /** Wait this long with the first one, for something else to finish moving. */
  delay?: number;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const last = useRef<{ lat: number; lng: number } | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [landed, setLanded] = useState(0);

  useEffect(() => {
    const node = box.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize((now) =>
        now.width === width && now.height === height ? now : { width, height },
      );
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!size.width || !size.height) return;
    let stale = false;
    // Racing past photos doesn't need a map of every one.
    const timer = setTimeout(
      async () => {
        let bitmap: ImageBitmap | null = null;
        // Tiles sometimes don't come the first time.
        for (let i = 0; i < 3 && !bitmap && !stale; i++) {
          if (i) await new Promise((resolve) => setTimeout(resolve, i * 1000));
          if (stale) return;
          bitmap = await draw({
            key: `map-${++count}`,
            lat,
            lng,
            zoom,
            ...size,
            dpr: Math.min(2, window.devicePixelRatio || 1),
          });
        }
        const node = box.current;
        if (!bitmap || stale || !node) {
          bitmap?.close();
          return;
        }
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        canvas.className = "absolute inset-0 size-full";
        canvas.getContext("bitmaprenderer")?.transferFromImageBitmap(bitmap);
        const old = [...node.children];
        node.append(canvas);
        const from = last.current;
        last.current = { lat, lng };
        setLanded((n) => n + 1);
        const clear = () => {
          for (const one of old) one.remove();
        };
        if (still()) return clear();
        const dx = from ? lng - from.lng : 0;
        const dy = from ? from.lat - lat : 0;
        const far = Math.hypot(dx, dy) || 1;
        canvas
          .animate(
            [
              {
                opacity: 0,
                transform: `translate(${(dx / far) * 40}px, ${(dy / far) * 40}px) scale(${from ? 1 : 1.12})`,
              },
              { opacity: 1, transform: "none" },
            ],
            { duration: 380, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
          )
          .finished.then(clear, clear);
      },
      last.current ? 120 : delay,
    );
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [lat, lng, zoom, size, delay]);

  return (
    <div
      className={cn("absolute inset-0 overflow-hidden bg-raised", className)}
    >
      <div ref={box} className="absolute inset-0" />
      {landed ? (
        <span
          key={landed}
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-full"
        >
          <IconMapPinFilled
            size={42}
            className="pin-land block text-ink drop-shadow-[0_3px_4px_rgb(0_0_0/0.6)]"
          />
        </span>
      ) : null}
      <p className="absolute bottom-0 right-0 z-[2] px-2 py-1 text-[10px] leading-none text-ink-3">
        ©{" "}
        {CREDITS.map(([name, href], index) => (
          <Fragment key={name}>
            {index > 0 ? ", " : null}
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              className="hover:text-ink"
            >
              {name}
            </a>
          </Fragment>
        ))}
      </p>
    </div>
  );
}
