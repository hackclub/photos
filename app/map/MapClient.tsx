"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import type { MapPoints } from "@/app/actions/map";
import type { MapParams } from "@/components/map/PhotoMap";
import LoadingSpinner from "@/components/ui/LoadingSpinner";

const MAP_HEIGHT =
  "h-[calc(100dvh-var(--bar)-var(--safe-top)-3.5rem-var(--safe-bottom))] md:h-[calc(100dvh-var(--bar)-var(--safe-top))]";

const Loading = () => (
  <div
    className={`${MAP_HEIGHT} flex items-center justify-center bg-canvas text-sm text-ink-3`}
  >
    <LoadingSpinner size="xl" label="Loading map…" />
  </div>
);

const PhotoMap = dynamic(() => import("@/components/map/PhotoMap"), {
  ssr: false,
  loading: Loading,
});

export default function MapClient({
  initialData,
  params,
}: {
  initialData: MapPoints | null;
  params: MapParams;
}) {
  // Setting up a map blocks everything for a moment. Photos are still on their
  // way over from the last page, so let them get there first.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), 520);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className={`${MAP_HEIGHT} -mb-2 w-full`}>
      {settled ? (
        <PhotoMap initialData={initialData} params={params} />
      ) : (
        <Loading />
      )}
    </div>
  );
}
