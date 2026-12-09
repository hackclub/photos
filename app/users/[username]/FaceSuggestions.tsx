"use client";

import Link from "next/link";
import { useState } from "react";
import type { getMyFaceSuggestions } from "@/app/actions/face-suggestions";
import {
  confirmFaceSuggestion,
  rejectFaceSuggestion,
} from "@/app/actions/mentions";
import { Photo } from "@/components/photos/Photo";
import { Button, EmptyState } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";

export type PendingFaceSuggestion = Awaited<
  ReturnType<typeof getMyFaceSuggestions>
>[number];

export function FaceSuggestions({
  items,
  onReviewed,
}: {
  items: PendingFaceSuggestion[];
  onReviewed: (id: string) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function review(id: string, accept: boolean) {
    setBusy(id);
    setError(null);
    try {
      const result = accept
        ? await confirmFaceSuggestion(id)
        : await rejectFaceSuggestion(id);
      if (result.success) onReviewed(id);
      else setError(result.error || "Couldn't review this match.");
    } catch {
      setError("Couldn't review this match. Try again.");
    } finally {
      setBusy(null);
    }
  }
  if (!items.length)
    return (
      <EmptyState
        title="All caught up"
        description="New face matches appear here for your review. Nothing is tagged automatically."
      />
    );
  return (
    <section
      className="px-4 pb-10 sm:px-6"
      aria-label="Your pending face suggestions"
    >
      <p className="mb-5 max-w-xl text-sm leading-6 text-ink-2">
        These matches are private to you until you accept. Accepting adds you to
        the photo’s People; “Not me” dismisses the match.
      </p>
      {error ? (
        <p role="alert" className="mb-4 text-sm text-red-400">
          {error}
        </p>
      ) : null}
      <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => (
          <li key={item.id}>
            <Link
              href={`/events/${item.slug}?photo=${item.mediaId}`}
              aria-label={`View ${item.filename}`}
            >
              <Photo
                src={`/media/${item.mediaId}/thumbnail?size=md`}
                alt={item.filename}
                className="aspect-[4/3] w-full overflow-hidden rounded-panel bg-surface"
              />
            </Link>
            <p className="mt-3 truncate text-sm text-ink">{item.album}</p>
            <div className="mt-2 flex gap-2">
              <Button
                disabled={busy !== null}
                onClick={() => review(item.id, true)}
              >
                {busy === item.id ? (
                  <LoadingSpinner size="sm" label="Saving…" />
                ) : (
                  "Accept match"
                )}
              </Button>
              <Button
                variant="ghost"
                disabled={busy !== null}
                onClick={() => review(item.id, false)}
              >
                Not me
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
