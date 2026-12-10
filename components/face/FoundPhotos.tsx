"use client";

import { Photo } from "@/components/photos/Photo";
import { Button } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";

export type Found = {
  count: number;
  eventCount: number;
  events: { name: string; slug: string; count: number }[];
  photos: { id: string; slug: string }[];
};

/** "We already found N photos of you". `found` is undefined while still looking. */
export function FoundPhotos({
  found,
  onContinue,
  onBack,
}: {
  found: Found | null | undefined;
  onContinue: () => void;
  onBack: () => void;
}) {
  if (found === undefined) {
    return (
      <div className="space-y-5 py-6 text-center" aria-live="polite">
        <LoadingSpinner size="lg" />
        <div>
          <h2 className="text-base font-semibold text-ink">
            Finding your photos…
          </h2>
          <p className="mt-1 text-sm text-ink-2">Almost there.</p>
        </div>
      </div>
    );
  }
  const count = found?.count ?? 0;
  return (
    <div className="space-y-5">
      {count > 0 && found ? (
        <>
          <div className="text-center">
            <h2 className="text-lg font-semibold text-ink">
              We already found {count} photo{count === 1 ? "" : "s"} of you
            </h2>
            <p className="mt-1 text-sm text-ink-2">
              {found.events
                .map((event) => event.name)
                .filter(Boolean)
                .slice(0, 3)
                .join(", ")}
              {found.eventCount > 3 ? ` and ${found.eventCount - 3} more` : ""}
            </p>
          </div>
          <ul className="grid grid-cols-4 gap-1.5">
            {found.photos.map((photo) => (
              <li key={photo.id}>
                <Photo
                  src={`/media/${photo.id}/thumbnail?size=sm`}
                  alt="A photo of you"
                  className="aspect-square w-full overflow-hidden rounded-ctl bg-canvas"
                />
              </li>
            ))}
          </ul>
          <p className="text-center text-xs text-ink-3">
            Join those albums to see and tag them.
          </p>
        </>
      ) : (
        <div className="text-center">
          <h2 className="text-lg font-semibold text-ink">You&apos;re set up</h2>
          <p className="mt-1 text-sm text-ink-2">
            No photos of you yet. When you join an album, we&apos;ll suggest the
            ones you&apos;re in.
          </p>
        </div>
      )}
      <div className="flex gap-2">
        <Button className="flex-1" onClick={onBack}>
          Back
        </Button>
        <Button variant="primary" className="flex-1" onClick={onContinue}>
          Continue
        </Button>
      </div>
    </div>
  );
}
