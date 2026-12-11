"use client";

import { useEffect, useState, useTransition } from "react";
import {
  deleteAllFaceData,
  getPrivacyOverview,
  updatePrivacyPreferences,
} from "@/app/actions/privacy";
import ConfirmModal from "@/components/ui/ConfirmModal";
import { Button } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";

type Overview = Awaited<ReturnType<typeof getPrivacyOverview>>;

export default function PrivacyPanel() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void getPrivacyOverview()
      .then(setOverview)
      .catch(() => setError("Could not load privacy settings."));
  }, []);

  if (!overview) {
    return (
      <div className="rounded-panel border border-line bg-surface p-5 text-sm text-ink-3">
        {error || <LoadingSpinner label="Loading privacy settings…" />}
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
        setError("Could not save privacy settings. Try again.");
      }
    });
  }

  return (
    <div className="space-y-4">
      {error ? (
        <p className="rounded-ctl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
          {error}
        </p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <DataCount label="Saved face scans" value={overview.counts.faceScans} />
        <DataCount
          label="AI suggestions"
          value={overview.counts.faceSuggestions}
        />
        <DataCount
          label="Confirmed mentions"
          value={overview.counts.mentions}
        />
      </div>
      {isPending ? (
        <LoadingSpinner size="sm" label="Updating privacy settings…" />
      ) : null}
      <div className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
        <Preference
          label="Public profile"
          description="Anyone can open your profile."
          checked={!preferences.hideProfile}
          disabled={isPending}
          onChange={(value) => update("hideProfile", !value)}
        />
        <Preference
          label="Share mentions"
          description="Other people can view the mentions tab on your profile."
          checked={!preferences.hideMentions}
          disabled={isPending}
          onChange={(value) => update("hideMentions", !value)}
        />
        <Preference
          label="Share AI suggestions"
          description="Suggested matches can appear publicly until confirmed or dismissed."
          checked={!preferences.hideAiSuggestions}
          disabled={isPending}
          onChange={(value) => update("hideAiSuggestions", !value)}
        />
        <Preference
          label="Face matching"
          description="Allow saved scans to be used for Includes me and blur requests."
          checked={preferences.matchingEnabled}
          disabled={isPending || overview.counts.faceScans === 0}
          onChange={(value) => update("matchingEnabled", value)}
        />
        <Preference
          label="Automatic suggestions"
          description="Look for you in events you join using your latest scan."
          checked={preferences.autoSuggestionsEnabled}
          disabled={isPending || !preferences.matchingEnabled}
          onChange={(value) => update("autoSuggestionsEnabled", value)}
        />
      </div>
      <div className="flex items-start justify-between gap-4 rounded-panel border border-line bg-surface p-4">
        <div>
          <p className="text-sm font-medium text-ink">Face data</p>
          <p className="mt-1 text-xs text-ink-3">
            Delete every saved template, pending suggestion, and future blur
            subscription.
          </p>
        </div>
        <Button
          variant="danger"
          size="sm"
          onClick={() => setConfirmDelete(true)}
          disabled={overview.counts.faceScans === 0 || isPending}
        >
          Delete
        </Button>
      </div>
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
        title="Delete all face data"
        message="This removes saved face templates and AI suggestions. Confirmed mentions and approved blur results remain."
        confirmText="Delete face data"
        cancelText="Cancel"
        danger
      />
    </div>
  );
}

function DataCount({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-panel border border-line bg-surface px-4 py-3">
      <p className="text-sm text-ink-3">{label}</p>
      <p className="mt-0.5 text-lg font-medium tabular-nums text-ink">
        {value}
      </p>
    </div>
  );
}

function Preference({
  label,
  description,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-5 px-4 py-3">
      <span>
        <span className="block text-sm font-medium text-ink">{label}</span>
        <span className="mt-0.5 block text-xs text-ink-3">{description}</span>
      </span>
      <input
        type="checkbox"
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="size-4 accent-accent disabled:opacity-40"
      />
    </label>
  );
}
