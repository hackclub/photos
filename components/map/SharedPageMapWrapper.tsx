"use client";
import dynamic from "next/dynamic";
import LoadingSpinner from "@/components/ui/LoadingSpinner";

const MiniMap = dynamic(() => import("@/components/map/MiniMap"), {
  ssr: false,
  loading: () => (
    <div className="h-full w-full bg-surface flex items-center justify-center text-ink-3 text-sm">
      <LoadingSpinner label="Loading map…" />
    </div>
  ),
});
interface Props {
  lat: number;
  lng: number;
  zoom?: number;
  className?: string;
}
export default function SharedPageMapWrapper(props: Props) {
  return <MiniMap {...props} />;
}
