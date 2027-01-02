"use client";

import {
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerSkipForwardFilled,
  IconPlayerStopFilled,
} from "@tabler/icons-react";
import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/cn";
import { query } from "@/lib/query";
import { Slide, type SlidePhoto } from "./slide";

const BATCH = 10;
const LOW = 3;
const CONTROL =
  "rounded-full bg-ink p-3 text-outline transition-transform duration-300 ease-spring jiggly:hover:scale-110 jiggly:active:scale-90";

/** Shuffles through photos for as long as the screen is on. */
/** Keeps the last one up when there's nothing after it yet. */
const next = <T,>(photos: T[]) =>
  photos.length > 1 ? photos.slice(1) : photos;

export function Slideshow({
  seconds,
  fill,
  ...source
}: {
  seconds: number;
  fill: boolean;
  seriesId?: string;
  eventId?: string;
}) {
  /** The first one is on screen. */
  const [photos, setPhotos] = useState<SlidePhoto[]>([]);
  const [paused, setPaused] = useState(false);
  const loading = useRef(false);

  const refill = useEffectEvent(async () => {
    if (loading.current || photos.length > LOW) return;
    loading.current = true;
    const more = await query("slides", {
      order: "random",
      limit: BATCH,
      ...source,
    }).catch(() => []);
    loading.current = false;
    setPhotos((now) => [...now, ...more]);
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: every time one is used up
  useEffect(() => void refill(), [photos.length]);

  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => {
      setPhotos(next);
      void refill();
    }, seconds * 1000);
    return () => clearInterval(timer);
  }, [paused, seconds]);

  const [photo, after] = photos;
  return (
    <div className="fixed inset-0 flex items-center justify-center overflow-hidden bg-black">
      {/* So that it's there when its turn comes. */}
      {after ? <img src={after.src} alt="" className="hidden" /> : null}
      {photo ? (
        <Slide
          key={photo.id}
          photo={photo}
          label="Photo"
          fill={fill}
          onError={() => setPhotos(next)}
        />
      ) : (
        <Spinner size="xl" label="Loading photos…" />
      )}
      <div
        className={cn(
          "absolute right-4 top-4 flex gap-2 transition-opacity duration-300 focus-within:opacity-100 hover:opacity-100",
          !paused && "opacity-0",
        )}
      >
        <button
          type="button"
          onClick={() => setPaused(!paused)}
          title={paused ? "Resume" : "Pause"}
          className={CONTROL}
        >
          {paused ? <IconPlayerPlayFilled /> : <IconPlayerPauseFilled />}
        </button>
        <button
          type="button"
          onClick={() => setPhotos(next)}
          title="Skip"
          className={CONTROL}
        >
          <IconPlayerSkipForwardFilled />
        </button>
        <Link href="/sign/random" title="Stop" className={CONTROL}>
          <IconPlayerStopFilled />
        </Link>
      </div>
    </div>
  );
}
