"use client";

import { IconX } from "@tabler/icons-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { Button, IconButton } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Problem } from "@/components/ui/field";
import { notify } from "@/components/ui/notify";
import { EmptyState } from "@/components/ui/page";
import { requestFaceBlur } from "@/features/blur/actions";
import {
  type BlurDrafts,
  canBlur,
  SENT,
  sendBlurs,
} from "@/features/blur/drafts";
import type { FoundMe } from "@/features/faces/components/includes-me-drawer";
import type { PickMode } from "@/features/gallery/components/photo-library";
import { useAction } from "@/hooks/use-action";
import type { MediaItem } from "@/lib/media-types";

const loadEditor = () => import("./blur-editor");
const BlurEditor = dynamic(
  () => loadEditor().then((module) => module.BlurEditor),
  { ssr: false },
);
const IncludesMeDrawer = dynamic(
  () =>
    import("@/features/faces/components/includes-me-drawer").then(
      (module) => module.IncludesMeDrawer,
    ),
  { ssr: false },
);

type Step = "idle" | "scan" | "manual";

/**
 * "Blur me": find yourself with your face, or tap the photos you're in and
 * blur them by hand. Either way an admin looks at it before it goes live.
 */
export function useBlurFlow(eventId: string) {
  const [step, setStep] = useState<Step>("idle");
  const [drafts, setDrafts] = useState<BlurDrafts>({});
  const [found, setFound] = useState<FoundMe | null>(null);
  const [editing, setEditing] = useState<{
    items: MediaItem[];
    id: string;
  } | null>(null);
  const marked = new Set(Object.keys(drafts));

  const start = () => {
    void loadEditor();
    setStep(marked.size > 0 ? "manual" : "scan");
  };
  const send = async (all: BlurDrafts) => {
    setEditing(null);
    setDrafts({});
    setStep("idle");
    if (await sendBlurs(all)) return;
    // Nothing you did is lost.
    setDrafts(all);
    setStep("manual");
  };
  const pickMode: PickMode | undefined =
    step === "manual"
      ? {
          marked,
          onPick: (item, all) =>
            canBlur(item)
              ? setEditing({ items: all.filter(canBlur), id: item.id })
              : notify("We can only blur photos, not videos."),
        }
      : undefined;

  const overlays = (
    <>
      {step === "scan" ? (
        <IncludesMeDrawer
          eventId={eventId}
          mode="blur"
          onClose={() => setStep("idle")}
          onManual={() => setStep("manual")}
          onApply={(result) => {
            setStep("idle");
            setFound(result);
          }}
        />
      ) : null}
      {found ? (
        <FaceReview
          eventId={eventId}
          found={found}
          onClose={() => setFound(null)}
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

/** The photos we think you're in. You say which ones are right. */
function FaceReview({
  eventId,
  found,
  onClose,
}: {
  eventId: string;
  found: FoundMe;
  onClose: () => void;
}) {
  const photos = [
    ...Map.groupBy(found.faces, (face) => face.mediaId).values(),
  ].map((faces) => ({
    face: faces.reduce((best, one) =>
      one.similarity > best.similarity ? one : best,
    ),
    isCrowded: faces.length > 1,
  }));
  const [picked, setPicked] = useState(
    () => new Set(photos.map(({ face }) => face.detectionId)),
  );
  const [send, { pending, error }] = useAction(requestFaceBlur, {
    onSuccess: () => {
      notify(SENT);
      onClose();
    },
  });
  const toggle = (id: string) => {
    const next = new Set(picked);
    if (!next.delete(id)) next.add(id);
    setPicked(next);
  };
  return (
    <Dialog
      title="Is this you?"
      size="lg"
      onClose={onClose}
      locked={pending}
      footer={
        <>
          <p className="min-w-0 flex-1 text-[13px] text-ink-2">
            We'll ask about new photos of you in here too.
          </p>
          <Button
            variant="primary"
            disabled={picked.size === 0}
            pending={pending && "Sending"}
            onClick={() => send(eventId, found.scanId, [...picked])}
          >
            Blur me in {picked.size}
          </Button>
        </>
      }
    >
      <p className="mb-4 text-sm">
        We get it wrong sometimes. Tap the ones that aren't you.
      </p>
      <Problem className="mb-4">{error}</Problem>
      {photos.length === 0 ? (
        <EmptyState
          title="Didn't find you"
          description="We might still be looking. Try again in a bit."
        />
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {photos.map(({ face, isCrowded }, index) => {
            const { x, y, width, height } = face.region;
            const middle = `${(x + width / 2) * 100}% ${(y + height / 2) * 100}%`;
            return (
              <li key={face.detectionId}>
                <button
                  type="button"
                  aria-label={`Photo ${index + 1}, blur me in it`}
                  aria-pressed={picked.has(face.detectionId)}
                  onClick={() => toggle(face.detectionId)}
                  className="block aspect-square w-full rotate-3 scale-90 rounded-lg bg-raised bg-no-repeat opacity-35 transition-[transform,opacity] duration-300 ease-spring aria-pressed:rotate-0 aria-pressed:scale-100 aria-pressed:opacity-100 jiggly:active:scale-95"
                  style={{
                    backgroundImage: `url(/media/${face.mediaId}/thumbnail?size=sm)`,
                    backgroundPosition: isCrowded ? "center" : middle,
                    backgroundSize: isCrowded ? "cover" : "240%",
                  }}
                />
              </li>
            );
          })}
        </ul>
      )}
    </Dialog>
  );
}
