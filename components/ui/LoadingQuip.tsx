"use client";

import LoadingSpinner from "./LoadingSpinner";

interface LoadingQuipProps {
  type?: "upload" | "map" | "download" | "delete";
  className?: string;
  showSpinner?: boolean;
}

const TEXT: Record<NonNullable<LoadingQuipProps["type"]>, string> = {
  upload: "Uploading…",
  map: "Loading map…",
  download: "Preparing download…",
  delete: "Deleting…",
};

/** Neutral status line with the shared loading animation. */
export default function LoadingQuip({
  type = "upload",
  className = "",
  showSpinner = true,
}: LoadingQuipProps) {
  return (
    <div
      className={`flex items-center justify-center text-sm text-ink-2 ${className}`}
    >
      {showSpinner ? (
        <LoadingSpinner size="sm" label={TEXT[type]} />
      ) : (
        <span>{TEXT[type]}</span>
      )}
    </div>
  );
}
