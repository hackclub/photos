"use client";
import { IconX } from "@tabler/icons-react";
import { type PointerEvent, useEffect, useState } from "react";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import type { MediaItem } from "@/types/media";

export type BlurRect = { x: number; y: number; width: number; height: number };
export type BlurDraft = {
  media: MediaItem;
  regions: BlurRect[];
  previewDataUrl: string;
};

export function BlurEditorModal({
  media,
  imageUrl,
  existing,
  onRefresh,
  onClose,
  onSave,
  onNext,
  onPrevious,
  hasNext,
  hasPrevious,
}: {
  media: MediaItem;
  imageUrl?: string | null;
  existing?: BlurDraft;
  onRefresh: () => void;
  onClose: () => void;
  onSave: (draft: BlurDraft) => void;
  onNext?: () => void;
  onPrevious?: () => void;
  hasNext?: boolean;
  hasPrevious?: boolean;
}) {
  const [regions, setRegions] = useState<BlurRect[]>(existing?.regions ?? []);
  const [start, setStart] = useState<{ x: number; y: number } | null>(null);
  const [current, setCurrent] = useState<BlurRect | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activeRegions = current ? [...regions, current] : regions;

  useEffect(() => {
    setRegions(existing?.regions ?? []);
    setStart(null);
    setCurrent(null);
  }, [existing]);

  const point = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };
  const save = async () => {
    if (!imageUrl || activeRegions.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      const previewDataUrl = await buildBlurPreview(imageUrl, regions);
      onSave({ media, regions, previewDataUrl });
    } catch {
      setError("Couldn't prepare the preview. Reload the photo and try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Choose blur regions"
      className="fixed inset-0 z-[90] bg-black/80 p-2 sm:p-4"
    >
      <div className="mx-auto flex h-full max-w-7xl flex-col overflow-hidden rounded-panel border border-line bg-surface">
        <div className="flex items-center justify-between border-b border-line p-4">
          <div>
            <p className="font-medium text-ink">Choose what to blur</p>
            <p className="mt-1 text-xs text-ink-2">
              Drag a box over yourself. Save to review before sending a request.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close blur editor"
            className="rounded-full p-2 text-ink-2 hover:bg-raised hover:text-ink"
          >
            <IconX size={20} stroke={1.5} />
          </button>
        </div>
        <div className="relative flex min-h-0 flex-1 items-center justify-center p-3">
          {hasPrevious && (
            <button
              type="button"
              onClick={onPrevious}
              className="absolute left-4 z-20 rounded-full bg-black/70 px-4 py-3 text-3xl leading-none text-white hover:bg-black/90"
              aria-label="Previous photo"
            >
              ‹
            </button>
          )}
          {hasNext && (
            <button
              type="button"
              onClick={onNext}
              className="absolute right-4 z-20 rounded-full bg-black/70 px-4 py-3 text-3xl leading-none text-white hover:bg-black/90"
              aria-label="Next photo"
            >
              ›
            </button>
          )}
          {imageUrl ? (
            <div
              className="relative max-h-full max-w-full touch-none select-none overflow-hidden rounded-xl"
              onDragStart={(e) => e.preventDefault()}
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                const p = point(e);
                setStart(p);
                setCurrent({ ...p, width: 0, height: 0 });
              }}
              onPointerMove={(e) => {
                e.preventDefault();
                if (!start) return;
                const p = point(e);
                setCurrent({
                  x: Math.min(start.x, p.x),
                  y: Math.min(start.y, p.y),
                  width: Math.abs(p.x - start.x),
                  height: Math.abs(p.y - start.y),
                });
              }}
              onPointerUp={(e) => {
                e.preventDefault();
                if (current && current.width > 0.01 && current.height > 0.01) {
                  setRegions((prev) => [...prev, current]);
                }
                setStart(null);
                setCurrent(null);
              }}
              onPointerCancel={() => {
                setStart(null);
                setCurrent(null);
              }}
            >
              <img
                src={imageUrl}
                alt={media.filename}
                onError={onRefresh}
                draggable={false}
                className="max-h-[72vh] max-w-full select-none object-contain"
              />
              {activeRegions.map((r, index) => (
                <div
                  key={`${r.x}-${r.y}-${index}`}
                  className="pointer-events-none absolute border border-blue-400 bg-blue-400/15 backdrop-blur-md"
                  style={{
                    left: `${r.x * 100}%`,
                    top: `${r.y * 100}%`,
                    width: `${r.width * 100}%`,
                    height: `${r.height * 100}%`,
                  }}
                />
              ))}
            </div>
          ) : (
            <LoadingSpinner label="Loading photo…" />
          )}
        </div>
        {error ? (
          <p role="alert" className="px-4 pb-3 text-sm text-red-400">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line p-4">
          <button
            type="button"
            onClick={() => setRegions([])}
            disabled={saving}
            className="min-h-10 rounded-ctl bg-raised px-4 py-2 text-sm font-medium text-ink hover:bg-hover disabled:opacity-50"
          >
            Clear
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={save}
              disabled={
                regions.length === 0 || !imageUrl || saving || !!current
              }
              className="min-h-10 rounded-ctl bg-ink px-5 py-2 text-sm font-medium text-canvas hover:opacity-90 disabled:opacity-50"
            >
              {saving ? (
                <LoadingSpinner size="sm" label="Preparing…" />
              ) : (
                "Save for review"
              )}
            </button>
            {hasNext && (
              <button
                type="button"
                onClick={onNext}
                className="min-h-10 rounded-ctl bg-raised px-4 py-2 text-sm font-medium text-ink hover:bg-hover"
              >
                Next
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export async function buildBlurPreview(src: string, regions: BlurRect[]) {
  const img = await loadImage(src);
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0);
  for (const r of regions) {
    const x = Math.round(r.x * canvas.width);
    const y = Math.round(r.y * canvas.height);
    const w = Math.round(r.width * canvas.width);
    const h = Math.round(r.height * canvas.height);
    ctx.save();
    ctx.filter = "blur(12px)";
    ctx.drawImage(canvas, x, y, w, h, x, y, w, h);
    ctx.restore();
  }
  return canvas.toDataURL("image/jpeg", 0.9);
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}
