"use client";

import { useEffect, useState } from "react";
import LoadingSpinner from "@/components/ui/loading-spinner";
import { Doodle } from "./doodle";

const CARDS = 6;

/** Going through the photos on the page, one by one, looking for you. */
export function Riffle({ title, note }: { title: string; note?: string }) {
  const [photos, setPhotos] = useState<string[]>([]);
  useEffect(() => {
    const seen = [
      ...document.querySelectorAll<HTMLImageElement>("[data-photo-id] img"),
    ]
      .map((image) => image.currentSrc)
      .filter((src) => src && !src.startsWith("data:"));
    setPhotos([...new Set(seen)].slice(0, CARDS));
  }, []);
  return (
    <div className="flex min-h-[22rem] flex-col items-center justify-center text-center">
      <div
        aria-hidden="true"
        className="relative h-40 w-36 [transform-style:preserve-3d]"
      >
        {photos.length > 2 ? (
          photos.map((src, i) => (
            <img
              key={src}
              src={src}
              alt=""
              className="riffle absolute inset-0 size-full rounded-lg object-cover"
              style={{
                animationDuration: `${photos.length * 0.55}s`,
                animationDelay: `${(i - photos.length) * 0.55}s`,
              }}
            />
          ))
        ) : (
          <Doodle className="size-36" />
        )}
      </div>
      <h3 className="lettering mt-6 text-2xl leading-tight text-ink">
        {title}
      </h3>
      <p className="mt-1 min-h-5 text-sm tabular-nums text-ink-2">{note}</p>
      <LoadingSpinner size="md" className="mt-3" />
    </div>
  );
}
