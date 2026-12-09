"use client";
import dynamic from "next/dynamic";
import type { MapPoints } from "@/app/actions/map";
import type { MapParams } from "@/components/map/PhotoMap";
import LoadingSpinner from "@/components/ui/LoadingSpinner";

const MAP_HEIGHT =
  "h-[calc(100dvh-7.5rem-env(safe-area-inset-bottom))] lg:h-[calc(100dvh-3.5rem)]";

const PhotoMap = dynamic(() => import("@/components/map/PhotoMap"), {
  ssr: false,
  loading: () => (
    <div
      className={`${MAP_HEIGHT} flex items-center justify-center bg-canvas text-sm text-ink-3`}
    >
      <LoadingSpinner size="xl" label="Loading map…" />
    </div>
  ),
});

export default function MapClient({
  initialData,
  params,
}: {
  initialData: MapPoints | null;
  params: MapParams;
}) {
  return (
    <div className={`${MAP_HEIGHT} w-full`}>
      <PhotoMap initialData={initialData} params={params} />
    </div>
  );
}
