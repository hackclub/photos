"use client";

import { IconX } from "@tabler/icons-react";
import { type ReactNode, useCallback, useMemo, useState } from "react";
import {
  submitBlurRequests,
  submitFaceBlurRequests,
} from "@/app/actions/blur-requests";
import IncludesMeDrawer from "@/components/face/IncludesMeDrawer";
import {
  type BlurDraft,
  BlurEditorModal,
  type BlurRect,
} from "@/components/media/BlurEditorModal";
import { Button, IconButton } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { cn } from "@/lib/cn";
import type { MediaItem } from "@/types/media";

type FaceMatch = {
  detectionId: string;
  mediaId: string;
  similarity: number;
  region: BlurRect;
};

type Step = "idle" | "scan" | "faces" | "manual" | "review";

/**
 * "Blur me": find yourself with face search (or pick photos by hand), choose
 * what to blur, and send a request. Replaces the old BlurMeGallery.
 */
export function useBlurFlow({
  eventId,
  signedIn,
}: {
  eventId: string;
  signedIn: boolean;
}) {
  const [step, setStep] = useState<Step>("idle");
  const [drafts, setDrafts] = useState<Record<string, BlurDraft>>({});
  const [editing, setEditing] = useState<MediaItem | null>(null);
  const [matches, setMatches] = useState<FaceMatch[]>([]);
  const [scanId, setScanId] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const start = useCallback(() => {
    if (!signedIn) return;
    setSent(false);
    setStep(Object.keys(drafts).length > 0 ? "manual" : "scan");
  }, [signedIn, drafts]);

  const cancel = useCallback(() => {
    setStep("idle");
    setDrafts({});
    setEditing(null);
  }, []);

  const marked = useMemo(() => new Set(Object.keys(drafts)), [drafts]);
  const draftList = Object.values(drafts);

  const pickMode =
    step === "manual"
      ? {
          marked,
          onPick: (item: MediaItem) => setEditing(item),
        }
      : undefined;

  const bar =
    step === "manual" ? (
      <div className="sticky top-14 z-30 flex items-center gap-3 border-b border-line bg-canvas px-4 py-2.5 sm:px-6">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-ink">Choose photos to blur</p>
          <p className="text-xs text-ink-3">
            Tap a photo, then draw over what should be blurred.
          </p>
        </div>
        <Button
          variant="primary"
          size="sm"
          disabled={draftList.length === 0}
          onClick={() => setStep("review")}
        >
          Review {draftList.length > 0 ? `(${draftList.length})` : ""}
        </Button>
        <Button size="sm" variant="ghost" onClick={cancel}>
          Cancel
        </Button>
      </div>
    ) : sent ? (
      <div className="flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-2.5 text-sm text-ink-2 sm:px-6">
        Sent. We'll review it and let you know.
        <IconButton label="Dismiss" onClick={() => setSent(false)}>
          <IconX size={16} stroke={1.5} />
        </IconButton>
      </div>
    ) : null;

  const overlays: ReactNode = (
    <>
      {signedIn ? (
        <IncludesMeDrawer
          eventId={eventId}
          open={step === "scan"}
          mode="blur"
          onClose={() => setStep("idle")}
          onManual={() => setStep("manual")}
          onApply={(found, id) => {
            setMatches(found);
            setScanId(id);
            setStep("faces");
          }}
        />
      ) : null}

      {step === "faces" && scanId ? (
        <FaceReview
          eventId={eventId}
          scanId={scanId}
          matches={matches}
          onClose={() => setStep("idle")}
          onSent={() => {
            setStep("idle");
            setMatches([]);
            setSent(true);
          }}
        />
      ) : null}

      {editing ? (
        <BlurEditorModal
          media={editing}
          imageUrl={editing.displayUrl ?? editing.thumbnailUrl}
          existing={drafts[editing.id]}
          onRefresh={() => {}}
          onClose={() => setEditing(null)}
          onSave={(draft) => {
            setDrafts((prev) => ({ ...prev, [draft.media.id]: draft }));
            setEditing(null);
          }}
        />
      ) : null}

      {step === "review" ? (
        <ReviewDrafts
          drafts={draftList}
          onBack={() => setStep("manual")}
          onRemove={(id) =>
            setDrafts((prev) => {
              const next = { ...prev };
              delete next[id];
              return next;
            })
          }
          onSent={() => {
            setDrafts({});
            setStep("idle");
            setSent(true);
          }}
        />
      ) : null}
    </>
  );

  return { start, pickMode, bar, overlays, active: step !== "idle" };
}

function Sheet({
  title,
  subtitle,
  onClose,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center sm:p-6">
      <button
        type="button"
        aria-label="Close"
        className="absolute inset-0 bg-black/75"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl border border-line-strong bg-surface sm:rounded-2xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-ink">{title}</h2>
            {subtitle ? (
              <p className="mt-0.5 text-sm text-ink-2">{subtitle}</p>
            ) : null}
          </div>
          <IconButton label="Close" onClick={onClose} className="-mr-2">
            <IconX size={18} stroke={1.5} />
          </IconButton>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
        <div className="shrink-0 border-t border-line px-5 py-4">{footer}</div>
      </div>
    </div>
  );
}

function FaceReview({
  eventId,
  scanId,
  matches,
  onClose,
  onSent,
}: {
  eventId: string;
  scanId: string;
  matches: FaceMatch[];
  onClose: () => void;
  onSent: () => void;
}) {
  const { rows, faceCount } = useMemo(() => {
    const best = new Map<string, FaceMatch>();
    const counts = new Map<string, number>();
    for (const match of matches) {
      counts.set(match.mediaId, (counts.get(match.mediaId) ?? 0) + 1);
      const current = best.get(match.mediaId);
      if (!current || match.similarity > current.similarity) {
        best.set(match.mediaId, match);
      }
    }
    return { rows: [...best.values()], faceCount: counts };
  }, [matches]);
  const [selected, setSelected] = useState(
    () => new Set(rows.map((row) => row.detectionId)),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await submitFaceBlurRequests({
        eventId,
        scanId,
        detectionIds: [...selected],
      });
      if (result.success) onSent();
      else setError(result.error || "Couldn't send the request");
    } catch {
      setError("Couldn't send the request. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      title="Review possible matches"
      subtitle="Face matching can be wrong. Keep only photos of you."
      onClose={onClose}
      footer={
        <div className="flex items-center justify-between gap-3">
          <p className="min-w-0 text-xs text-ink-3">
            {error ? (
              <span className="text-red-400">{error}</span>
            ) : (
              "New matches in this album will be checked too."
            )}
          </p>
          <Button
            variant="primary"
            disabled={busy || selected.size === 0}
            onClick={submit}
          >
            {busy ? (
              <LoadingSpinner size="sm" label="Sending…" />
            ) : (
              `Request blur (${selected.size})`
            )}
          </Button>
        </div>
      }
    >
      {rows.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-sm font-medium text-ink">No matches yet</p>
          <p className="mt-1 text-sm text-ink-3">
            Face matching may still be running. Try again later.
          </p>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {rows.map((match) => {
            const checked = selected.has(match.detectionId);
            const multiple = (faceCount.get(match.mediaId) ?? 0) > 1;
            const cx = (match.region.x + match.region.width / 2) * 100;
            const cy = (match.region.y + match.region.height / 2) * 100;
            return (
              <li key={match.detectionId}>
                <button
                  type="button"
                  aria-label={`Select photo ${match.mediaId} for a blur request`}
                  aria-pressed={checked}
                  onClick={() =>
                    setSelected((current) => {
                      const next = new Set(current);
                      if (checked) next.delete(match.detectionId);
                      else next.add(match.detectionId);
                      return next;
                    })
                  }
                  className={cn(
                    "relative block aspect-square w-full overflow-hidden rounded-ctl border transition",
                    checked ? "border-ink" : "border-line opacity-40",
                  )}
                >
                  <span
                    className="absolute inset-0 bg-raised bg-no-repeat"
                    style={{
                      backgroundImage: `url(/media/${match.mediaId}/thumbnail?size=sm)`,
                      backgroundPosition: multiple ? "center" : `${cx}% ${cy}%`,
                      backgroundSize: multiple ? "cover" : "240%",
                    }}
                  />
                  {checked ? (
                    <span className="absolute right-2 top-2 rounded-md bg-ink px-1.5 py-0.5 text-[11px] font-medium text-canvas">
                      Selected
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Sheet>
  );
}

function ReviewDrafts({
  drafts,
  onBack,
  onRemove,
  onSent,
}: {
  drafts: BlurDraft[];
  onBack: () => void;
  onRemove: (id: string) => void;
  onSent: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await submitBlurRequests(
        drafts.map((draft) => ({
          mediaId: draft.media.id,
          regions: draft.regions,
        })),
      );
      if (result.success) onSent();
      else setError(result.error || "Couldn't send the request");
    } catch {
      setError("Couldn't send the request. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      title="Check your photos"
      subtitle="This is how they'll look once blurred."
      onClose={onBack}
      footer={
        <div className="flex items-center justify-between gap-3">
          <p className="min-w-0 text-xs text-red-400">{error}</p>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onBack}>
              Back
            </Button>
            <Button
              variant="primary"
              disabled={busy || drafts.length === 0}
              onClick={submit}
            >
              {busy ? (
                <LoadingSpinner size="sm" label="Sending…" />
              ) : (
                "Send request"
              )}
            </Button>
          </div>
        </div>
      }
    >
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {drafts.map((draft) => (
          <li key={draft.media.id}>
            {/* biome-ignore lint/performance/noImgElement: data URL preview */}
            <img
              src={draft.previewDataUrl}
              alt={draft.media.filename}
              className="aspect-square w-full rounded-ctl border border-line object-cover"
            />
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <p className="truncate text-xs text-ink-3">
                {draft.media.filename}
              </p>
              <button
                type="button"
                onClick={() => onRemove(draft.media.id)}
                className="text-xs font-medium text-ink-2 hover:text-red-400"
              >
                Remove
              </button>
            </div>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
