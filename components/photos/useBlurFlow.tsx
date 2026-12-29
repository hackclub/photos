"use client";

import { IconX } from "@tabler/icons-react";
import dynamic from "next/dynamic";
import { type ReactNode, useCallback, useMemo, useState } from "react";
import { submitFaceBlurRequests } from "@/app/actions/blur-requests";
import IncludesMeDrawer from "@/components/face/IncludesMeDrawer";
import {
  type BlurDrafts,
  type BlurRect,
  canBlur,
  sendBlurs,
} from "@/components/media/blur-drafts";
import { Button, IconButton } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { notify } from "@/components/ui/notify";
import { cn } from "@/lib/cn";
import { plainError } from "@/lib/plain-error";
import type { MediaItem } from "@/types/media";

const loadEditor = () => import("@/components/media/BlurEditor");
const BlurEditor = dynamic(loadEditor, { ssr: false });

type FaceMatch = {
  detectionId: string;
  mediaId: string;
  similarity: number;
  region: BlurRect;
};

type Step = "idle" | "scan" | "faces" | "manual";

/**
 * "Blur me": find yourself with your face, or tap the photos you're in and
 * blur them by hand. Either way an admin looks at it before it goes live.
 */
export function useBlurFlow({
  eventId,
  signedIn,
}: {
  eventId: string;
  signedIn: boolean;
}) {
  const [step, setStep] = useState<Step>("idle");
  const [drafts, setDrafts] = useState<BlurDrafts>({});
  const [editing, setEditing] = useState<{
    items: MediaItem[];
    id: string;
  } | null>(null);
  const [matches, setMatches] = useState<FaceMatch[]>([]);
  const [scanId, setScanId] = useState<string | null>(null);

  const start = useCallback(() => {
    if (!signedIn) return;
    void loadEditor();
    setStep(Object.keys(drafts).length > 0 ? "manual" : "scan");
  }, [signedIn, drafts]);

  const marked = useMemo(() => new Set(Object.keys(drafts)), [drafts]);

  const send = async (all: BlurDrafts) => {
    setEditing(null);
    setDrafts({});
    setStep("idle");
    if (await sendBlurs(all)) return;
    // Nothing you did is lost.
    setDrafts(all);
    setStep("manual");
  };

  const pickMode =
    step === "manual"
      ? {
          marked,
          onPick: (item: MediaItem, all: MediaItem[]) => {
            if (canBlur(item)) {
              setEditing({ items: all.filter(canBlur), id: item.id });
            } else notify("We can only blur photos, not videos.");
          },
        }
      : undefined;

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
            notify("Sent! An admin will look at it.");
          }}
        />
      ) : null}

      {step === "manual" && !editing ? (
        <div
          data-selection-dock
          role="toolbar"
          aria-label="Blur me"
          className="fixed inset-x-0 bottom-[max(0.75rem,var(--safe-bottom))] z-40 flex justify-center px-3"
        >
          <div className="selection-dock flex h-16 items-center gap-2 rounded-full bg-raised pl-2 pr-3 text-ink shadow-[0_16px_40px_-6px_rgb(0_0_0/0.9)]">
            <IconButton label="Stop" onClick={() => setStep("idle")}>
              <IconX size={22} stroke={3} />
            </IconButton>
            <p className="lettering whitespace-nowrap pr-3 text-lg">
              {marked.size === 0
                ? "Tap a photo you're in"
                : `${marked.size} blurred`}
            </p>
            {marked.size > 0 ? (
              <Button variant="primary" onClick={() => void send(drafts)}>
                Send
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {editing ? (
        <BlurEditor
          items={editing.items}
          startId={editing.id}
          drafts={drafts}
          onClose={(all) => {
            setDrafts(all);
            setEditing(null);
          }}
          onSend={(all) => void send(all)}
        />
      ) : null}
    </>
  );

  return { start, pickMode, overlays };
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
        className="scrim absolute inset-0 bg-black/75"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-[28px] bg-surface sheet sm:rounded-[28px]"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 px-5 pb-2 pt-4">
          <div>
            <h2 className="lettering text-2xl leading-tight text-ink">
              {title}
            </h2>
            {subtitle ? (
              <p className="mt-0.5 text-sm text-ink-2">{subtitle}</p>
            ) : null}
          </div>
          <IconButton label="Close" onClick={onClose} className="-mr-2">
            <IconX size={18} stroke={1.5} />
          </IconButton>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
        <div className="shrink-0 px-5 py-4">{footer}</div>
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
      else setError(plainError(result.error));
    } catch {
      setError("That didn't send. Try again?");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      title="Is this you?"
      subtitle="We get it wrong sometimes. Tap the ones that aren't you."
      onClose={onClose}
      footer={
        <div className="flex items-center justify-between gap-3">
          <p className="min-w-0 text-[13px] text-ink-2">
            {error ? (
              <span className="text-danger">{error}</span>
            ) : (
              "We'll ask about new photos of you in here too."
            )}
          </p>
          <Button
            variant="primary"
            disabled={busy || selected.size === 0}
            onClick={submit}
          >
            {busy ? (
              <LoadingSpinner size="sm" label="Sending" />
            ) : (
              `Blur me in ${selected.size}`
            )}
          </Button>
        </div>
      }
    >
      {rows.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-sm font-medium text-ink">Didn't find you</p>
          <p className="mt-1 text-sm text-ink-3">
            We might still be looking. Try again in a bit.
          </p>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {rows.map((match, at) => {
            const checked = selected.has(match.detectionId);
            const multiple = (faceCount.get(match.mediaId) ?? 0) > 1;
            const cx = (match.region.x + match.region.width / 2) * 100;
            const cy = (match.region.y + match.region.height / 2) * 100;
            return (
              <li key={match.detectionId}>
                <button
                  type="button"
                  aria-label={`Photo ${at + 1}, blur me in it`}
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
                    "relative block aspect-square w-full overflow-hidden rounded-lg transition-[transform,opacity] duration-300 ease-spring motion-safe:active:scale-95",
                    checked ? "" : "rotate-3 scale-90 opacity-35",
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
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Sheet>
  );
}
