"use client";

import { useEffect, useState, useTransition } from "react";
import {
  deleteAllFaceData,
  getPrivacyOverview,
  updatePrivacyPreferences,
} from "@/app/actions/privacy";
import { Doodle } from "@/components/face/Doodle";
import ConfirmModal from "@/components/ui/ConfirmModal";
import { Button } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { Switch } from "@/components/ui/Switch";

type Overview = Awaited<ReturnType<typeof getPrivacyOverview>>;

export default function PrivacyPanel({
  initial = null,
}: {
  /** From the page, so nothing below it jumps. */
  initial?: Overview | null;
}) {
  const [overview, setOverview] = useState(initial);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initial) return;
    void getPrivacyOverview()
      .then(setOverview)
      .catch(() => setError("Couldn't load these. Refresh to try again."));
  }, [initial]);

  if (!overview) {
    return (
      <div className="flex min-h-40 items-center justify-center text-sm text-ink-2">
        {error || <LoadingSpinner size="lg" />}
      </div>
    );
  }

  const preferences = overview.preferences;
  function update(key: keyof typeof preferences, value: boolean) {
    const previous = overview!;
    const next = { ...preferences, [key]: value };
    setError(null);
    setOverview({ ...overview!, preferences: next });
    startTransition(async () => {
      try {
        await updatePrivacyPreferences({
          matchingEnabled: next.matchingEnabled,
          autoSuggestionsEnabled: next.autoSuggestionsEnabled,
          hideProfile: next.hideProfile,
          hideMentions: next.hideMentions,
          hideAiSuggestions: next.hideAiSuggestions,
        });
      } catch {
        setOverview(previous);
        setError("That didn't save. Try again?");
      }
    });
  }
  const scanned = overview.counts.faceScans > 0;

  return (
    <div>
      {error ? (
        <p role="alert" className="mb-2 text-sm text-danger">
          {error}
        </p>
      ) : null}
      <Switch
        label="Anyone can open my profile"
        hint="Off means only you and admins can."
        checked={!preferences.hideProfile}
        disabled={isPending}
        onChange={(value) => update("hideProfile", !value)}
      />
      <Switch
        label="Show photos I'm tagged in"
        hint="On your profile, to other people."
        checked={!preferences.hideMentions}
        disabled={isPending}
        onChange={(value) => update("hideMentions", !value)}
      />
      <Switch
        label="Show photos that might be me"
        hint="Other people can see our guesses before you've checked them."
        checked={!preferences.hideAiSuggestions}
        disabled={isPending}
        onChange={(value) => update("hideAiSuggestions", !value)}
      />

      <div className="mt-8 flex items-center gap-4">
        <Doodle
          className="size-20 shrink-0"
          mood={scanned && preferences.matchingEnabled ? "hi" : "asleep"}
        />
        <div>
          <h2 className="lettering text-2xl text-ink">Your face</h2>
          <p className="text-sm text-ink-2">
            {scanned
              ? preferences.matchingEnabled
                ? "We know what you look like."
                : "We're not looking for you."
              : "You haven't scanned it, so we don't have anything saved."}
          </p>
        </div>
      </div>
      {scanned ? (
        <div className="mt-2">
          <Switch
            label="Use my scan to find me"
            hint="For Includes me and Blur me."
            checked={preferences.matchingEnabled}
            disabled={isPending}
            onChange={(value) => update("matchingEnabled", value)}
          />
          <Switch
            label="Keep looking for me"
            hint="In every album you join."
            checked={preferences.autoSuggestionsEnabled}
            disabled={isPending || !preferences.matchingEnabled}
            onChange={(value) => update("autoSuggestionsEnabled", value)}
          />
          <Button
            variant="danger"
            className="mt-3"
            onClick={() => setConfirmDelete(true)}
            disabled={isPending}
          >
            Delete my scan
          </Button>
        </div>
      ) : null}
      <ConfirmModal
        isOpen={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => {
          startTransition(async () => {
            await deleteAllFaceData();
            setConfirmDelete(false);
            setOverview(await getPrivacyOverview());
          });
        }}
        title="Forget your face?"
        message="We'll delete your scan and any guesses you haven't checked, and stop blurring you in new photos. Tags and blurs you already have stay."
        confirmText="Forget it"
        cancelText="Keep it"
        timerSeconds={0}
        danger
      />
    </div>
  );
}
