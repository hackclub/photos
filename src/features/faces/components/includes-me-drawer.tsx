"use client";

import { IconArrowLeft, IconX } from "@tabler/icons-react";
import {
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { Button, IconButton } from "@/components/ui/button";
import { ConfirmDialog, Modal } from "@/components/ui/dialog";
import { Problem } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import {
  deleteScan,
  discover,
  type FaceMatch,
  listScans,
  type Mode,
  messageOf,
  type Scan,
  saveScan,
  searchAlbum,
} from "@/features/faces/lib/api";
import { useFaceScan } from "@/features/faces/lib/use-face-scan";
import { usePhoneLink } from "@/features/faces/lib/use-phone-link";
import { cn } from "@/lib/cn";
import { Doodle } from "./doodle";
import { FaceCamera } from "./face-camera";
import { FACE_PRIVACY, QrPrint } from "./qr-print";
import { Riffle } from "./riffle";

type Step = "loading" | "intro" | "phone" | "camera" | "looking" | "known";

const ASK_AGAIN_MS = 2500;
/** Blurring somebody in all their photos needs a good, recent scan. */
const BLUR_SCAN_MS = 30 * 24 * 60 * 60 * 1000;
const isUsable = (scan: Scan, mode: Mode) =>
  mode === "filter" ||
  (scan.highQuality && Date.now() - Date.parse(scan.createdAt) < BLUR_SCAN_MS);

const scanDate = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
});

export type FoundMe = { scanId: string; ids: string[]; faces: FaceMatch[] };

/**
 * Finds you: shows a code for your phone or uses this camera, scans your face,
 * and looks through the photos.
 */
export function IncludesMeDrawer({
  eventId,
  mode = "filter",
  fresh = false,
  onClose,
  onApply,
  onManual,
}: {
  /** Leave it out to look in every album you can see. */
  eventId?: string;
  mode?: Mode;
  /** They never scanned, so there's nothing to look up first. */
  fresh?: boolean;
  onClose: () => void;
  onApply: (found: FoundMe) => void;
  onManual?: () => void;
}) {
  const [step, setStep] = useState<Step>(fresh ? "intro" : "loading");
  const [scan, setScan] = useState<Scan | null>(null);
  const [autoSuggestions, setAutoSuggestions] = useState(true);
  const [progress, setProgress] = useState<string>();
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const searching = useRef<AbortController | null>(null);

  const findScan = async () => {
    const { scans, autoSuggestionsEnabled } = await listScans();
    setAutoSuggestions(autoSuggestionsEnabled);
    const usable = scans.find((one) => isUsable(one, mode)) ?? null;
    setScan(usable);
    return usable;
  };

  const lookIn = async (album: string, scanId: string, signal: AbortSignal) => {
    for (let poll = false; ; poll = true) {
      const found = await searchAlbum(
        { eventId: album, scanId, mode, poll },
        signal,
      );
      const { indexed, total } = found.progress;
      if (indexed >= total) {
        const ids = found.matches.map((match) => match.mediaId);
        return { scanId: found.scanId, ids, faces: found.matches };
      }
      setProgress(`${indexed} of ${total}`);
      await new Promise((resolve) => setTimeout(resolve, ASK_AGAIN_MS));
      signal.throwIfAborted();
    }
  };
  const lookEverywhere = async (scanId: string, signal: AbortSignal) => {
    const { ids = [] } = await discover(scanId, true, signal);
    if (ids.length > 0) return { scanId, ids, faces: [] };
    throw new Error(
      "Couldn't find you in any photos yet. More get added all the time, so try again later.",
    );
  };
  const search = async (scanId: string) => {
    searching.current?.abort();
    const mine = new AbortController();
    searching.current = mine;
    setStep("looking");
    setError(null);
    setProgress(undefined);
    try {
      const found = eventId
        ? await lookIn(eventId, scanId, mine.signal)
        : await lookEverywhere(scanId, mine.signal);
      if (!mine.signal.aborted) onApply(found);
    } catch (failure) {
      if (mine.signal.aborted) return;
      setError(messageOf(failure));
      await findScan().catch(() => {});
      setStep("known");
    }
  };

  const camera = useFaceScan({
    send: (frames, signal) =>
      saveScan(
        frames,
        { eventId, highQuality: mode === "blur", autoSuggestions },
        signal,
      ),
    onSent: ({ scan: saved }) => saved && void search(saved.id),
  });
  const phone = usePhoneLink({
    wanted: step === "phone",
    eventId,
    mode,
    autoSuggestions,
    onScanned: search,
  });

  const begin = useEffectEvent(async () => {
    if (fresh) return;
    try {
      const usable = await findScan();
      // You've done this before: straight to your photos.
      if (usable && mode === "filter") await search(usable.id);
      else setStep(usable ? "known" : "intro");
    } catch (failure) {
      setError(messageOf(failure));
      setStep("intro");
    }
  });
  useEffect(() => {
    void begin();
    return () => searching.current?.abort();
  }, []);

  const openCamera = () => {
    setStep("camera");
    setError(null);
    void camera.start();
  };
  const back = () => {
    camera.stop();
    setError(null);
    setStep("intro");
  };

  const isBlur = mode === "blur";
  const problem = { phone: phone.error, camera: camera.error }[step as string];
  const shownError = problem ?? error;
  const manual =
    isBlur && onManual ? (
      <Button variant="ghost" onClick={onManual}>
        Pick them myself
      </Button>
    ) : null;

  const steps: Record<Step, () => ReactNode> = {
    loading: () => (
      <div className="flex min-h-64 items-center justify-center">
        <Spinner size="lg" />
      </div>
    ),
    intro: () => (
      <>
        <div data-face-spot>
          <Doodle
            className="size-36"
            mood={error ? "oops" : fresh ? "happy" : "hi"}
          />
        </div>
        <h2 className="lettering mt-5 text-3xl leading-tight">
          {isBlur ? "Which ones are you in?" : "Find photos of you"}
        </h2>
        <p className="mt-2 max-w-72 text-[15px] text-ink-2">
          {isBlur
            ? "Show us your face and we'll look. You check them all before anything gets sent."
            : "Show us your face and we'll find the photos you're in, and new ones as they come."}
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <Button
            variant="primary"
            size="lg"
            // Phones have the better camera, so computers show a code first.
            onClick={() =>
              window.matchMedia("(min-width: 768px)").matches
                ? setStep("phone")
                : openCamera()
            }
          >
            Scan my face
          </Button>
          {manual}
        </div>
        <p className="mt-6 text-pretty text-[13px] text-ink-3">
          {FACE_PRIVACY}
        </p>
      </>
    ),
    phone: () => (
      <>
        <h2 className="lettering text-3xl leading-tight">Grab your phone</h2>
        <p className="mt-1 text-[15px] text-ink-2" aria-live="polite">
          {phone.status === "opened"
            ? "Got it. Carry on over there."
            : phone.status === "processing"
              ? "Nearly done"
              : "Point its camera at this"}
        </p>
        {phone.error && !phone.url ? (
          <Doodle className="my-7 size-36" mood="oops" />
        ) : (
          <QrPrint url={phone.url} connected={phone.connected} />
        )}
        {phone.error ? (
          <Button className="mb-2" onClick={phone.renew}>
            New code
          </Button>
        ) : null}
        <Button variant="ghost" onClick={openCamera}>
          Use this computer's camera
        </Button>
      </>
    ),
    camera: () =>
      camera.sending ? (
        <Riffle title="Got it, one sec" />
      ) : (
        <div className="-mt-2 flex w-full flex-col items-center">
          <FaceCamera {...camera.preview} className="w-[min(17rem,46dvh)]" />
          {camera.camera === "off" ? (
            <Button variant="primary" className="mt-6" onClick={openCamera}>
              Try again
            </Button>
          ) : null}
        </div>
      ),
    looking: () => <Riffle title="Looking for you" note={progress} />,
    known: () => (
      <>
        <Doodle className="size-36" mood={error ? "oops" : "hi"} />
        <h2 className="lettering mt-5 text-3xl leading-tight">
          {error ? "Hmm" : "Hey, it's you"}
        </h2>
        {scan ? (
          <p className="mt-2 text-[15px] text-ink-2">
            You scanned your face on {scanDate.format(new Date(scan.createdAt))}
            .
          </p>
        ) : null}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          {scan ? (
            <Button
              variant="primary"
              size="lg"
              onClick={() => void search(scan.id)}
            >
              {error ? "Look again" : "Find me"}
            </Button>
          ) : null}
          {manual}
        </div>
        <div className="mt-4 flex gap-1">
          <Button variant="ghost" size="sm" onClick={back}>
            Scan again
          </Button>
          {scan ? (
            <Button variant="ghost" size="sm" onClick={() => setDeleting(true)}>
              Delete my scan
            </Button>
          ) : null}
        </div>
      </>
    ),
  };

  return (
    <Modal
      onClose={onClose}
      aria-label={isBlur ? "Blur me" : "Photos of you"}
      className="items-end sm:items-center sm:p-6"
    >
      <div
        className={cn(
          // A face is flying in by itself, so the dialog stays where it is.
          fresh ? "scrim" : "sheet",
          "relative flex max-h-[94dvh] w-full max-w-[26rem] flex-col overflow-hidden rounded-t-[28px] bg-surface pb-(--safe-bottom) text-ink shadow-2xl sm:rounded-[28px]",
        )}
      >
        <div className="absolute inset-x-3 top-3 z-10 flex justify-between">
          {step === "phone" || step === "camera" ? (
            <IconButton label="Back" onClick={back}>
              <IconArrowLeft size={20} stroke={2.5} />
            </IconButton>
          ) : (
            <span />
          )}
          <IconButton label="Close" onClick={onClose}>
            <IconX size={20} stroke={2.5} />
          </IconButton>
        </div>
        <div className="overflow-y-auto overscroll-contain px-6 pb-6 pt-14">
          <Problem className="mb-4 mt-0 text-center">{shownError}</Problem>
          <section
            key={step}
            className={cn(
              "flex flex-col items-center text-center",
              !(fresh && step === "intro") && "face-step",
            )}
          >
            {steps[step]()}
          </section>
        </div>
      </div>
      {deleting && scan ? (
        <ConfirmDialog
          title="Delete your scan?"
          confirm="Delete it"
          cancel="Keep it"
          pending="Deleting"
          wait={0}
          onClose={() => setDeleting(false)}
          onConfirm={async () => {
            await deleteScan(scan.id);
            setError(null);
            if (!(await findScan())) setStep("intro");
          }}
        >
          We won't be able to find you in photos until you scan again.
        </ConfirmDialog>
      ) : null}
    </Modal>
  );
}
