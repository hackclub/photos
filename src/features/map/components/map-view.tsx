"use client";

import dynamic from "next/dynamic";
import { type ComponentProps, useEffect, useState } from "react";
import { EmptyState } from "@/components/ui/page";
import { Spinner } from "@/components/ui/spinner";
import type { PhotoMap as PhotoMapType } from "./photo-map";

const Loading = () => <Spinner size="xl" label="Loading map…" />;
const PhotoMap = dynamic(
  () => import("./photo-map").then((module) => module.PhotoMap),
  { ssr: false, loading: Loading },
);

/** Setting up a map blocks everything for a moment. */
const ARRIVE_MS = 520;

export function MapView(props: ComponentProps<typeof PhotoMapType>) {
  const isEmpty = props.points.photos.length + props.points.albums.length === 0;
  // Photos are still on their way over from the last page, so let them get
  // there first.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), ARRIVE_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="-mb-2 flex h-[calc(100dvh-var(--bar)-var(--safe-top)-3.5rem-var(--safe-bottom))] w-full items-center justify-center text-ink-3 md:h-[calc(100dvh-var(--bar)-var(--safe-top))]">
      {isEmpty ? (
        <EmptyState
          title="Nothing on the map yet"
          description="Photos show up here when they know where they were taken."
        />
      ) : settled ? (
        <PhotoMap {...props} />
      ) : (
        <Loading />
      )}
    </div>
  );
}
