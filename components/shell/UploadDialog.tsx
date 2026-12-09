"use client";

import { IconX } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { getUploadTargets, type UploadTarget } from "@/app/actions/library";
import PhotoUploader from "@/components/media/PhotoUploader";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { IconButton } from "@/components/ui/kit";

/**
 * Upload from anywhere: pick an album, then drop files. When `eventId` is
 * given (album page) the picker is skipped.
 */
export function UploadDialog({
  onClose,
  eventId,
  initialFiles,
}: {
  onClose: () => void;
  eventId?: string;
  /** Files already chosen (e.g. dropped); queued as soon as an album is picked. */
  initialFiles?: File[];
}) {
  const [targets, setTargets] = useState<UploadTarget[] | null>(null);
  const [chosen, setChosen] = useState<string | null>(eventId ?? null);

  useEffect(() => {
    if (eventId) return;
    let cancelled = false;
    void getUploadTargets().then((list) => {
      if (cancelled) return;
      setTargets(list);
      if (list.length === 1) setChosen(list[0].id);
    });
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center p-0 sm:items-center sm:p-6">
      <button
        type="button"
        aria-label="Close"
        className="absolute inset-0 bg-black/70"
        onClick={onClose}
      />
      <div className="relative flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-line-strong bg-surface sm:rounded-2xl">
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-line px-5">
          <h2 className="text-sm font-medium text-ink">Upload</h2>
          <IconButton label="Close" onClick={onClose} className="-mr-2">
            <IconX size={18} stroke={1.75} />
          </IconButton>
        </div>
        <div className="overflow-y-auto p-5">
          {chosen ? (
            <>
              {targets && targets.length > 1 ? (
                <button
                  type="button"
                  onClick={() => setChosen(null)}
                  className="mb-4 text-sm text-ink-2 hover:text-ink"
                >
                  ← {targets.find((t) => t.id === chosen)?.name}
                </button>
              ) : null}
              <PhotoUploader
                eventId={chosen}
                eventSlug={targets?.find((t) => t.id === chosen)?.slug}
                initialFiles={initialFiles}
                onComplete={onClose}
              />
            </>
          ) : targets === null ? (
            <div className="flex justify-center py-10">
              <LoadingSpinner label="Loading albums…" />
            </div>
          ) : targets.length === 0 ? (
            <p className="py-10 text-center text-sm text-ink-2">
              Join an album first, then you can add photos to it.
            </p>
          ) : (
            <>
              <p className="mb-3 text-sm text-ink-2">
                {initialFiles?.length
                  ? `Add ${initialFiles.length} ${initialFiles.length === 1 ? "file" : "files"} to album`
                  : "Add to album"}
              </p>
              <ul className="divide-y divide-line overflow-hidden rounded-panel border border-line">
                {targets.map((target) => (
                  <li key={target.id}>
                    <button
                      type="button"
                      onClick={() => setChosen(target.id)}
                      className="flex w-full items-center justify-between px-4 py-3 text-left text-sm text-ink hover:bg-raised"
                    >
                      <span className="truncate">{target.name}</span>
                      {target.eventDate ? (
                        <span className="ml-4 shrink-0 text-xs text-ink-3">
                          {new Intl.DateTimeFormat("en-US", {
                            month: "short",
                            year: "numeric",
                            timeZone: "UTC",
                          }).format(new Date(target.eventDate))}
                        </span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
