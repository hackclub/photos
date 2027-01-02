"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Problem, Switch } from "@/components/ui/field";
import { deleteAllFaceData, updatePrivacy } from "@/features/faces/actions";
import type { PrivacyOverview } from "@/features/faces/queries";
import { useAction } from "@/hooks/use-action";
import { Doodle } from "./doodle";

type Preferences = PrivacyOverview["preferences"];

export function PrivacyPanel({ overview }: { overview: PrivacyOverview }) {
  const [now, setNow] = useState(overview.preferences);
  const [scanned, setScanned] = useState(overview.counts.scans > 0);
  const [forgetting, setForgetting] = useState(false);
  const [save, { pending, error }] = useAction(updatePrivacy);

  const row = (
    key: keyof Preferences,
    label: string,
    hint: string,
    { flipped = false, disabled = false } = {},
  ) => (
    <Switch
      label={label}
      hint={hint}
      checked={now[key] !== flipped}
      disabled={pending || disabled}
      onChange={async (checked) => {
        const next = { ...now, [key]: checked !== flipped };
        setNow(next);
        if (!(await save(next))) setNow(now);
      }}
    />
  );

  return (
    <div>
      <Problem className="mb-2 mt-0">{error}</Problem>
      {row(
        "hideProfile",
        "Anyone can open my profile",
        "Off means only you and admins can.",
        { flipped: true },
      )}
      {row(
        "hideMentions",
        "Show photos I'm tagged in",
        "On your profile, to other people.",
        { flipped: true },
      )}
      {row(
        "hideAiSuggestions",
        "Show photos that might be me",
        "Other people can see our guesses before you've checked them.",
        { flipped: true },
      )}
      <div className="mt-8 flex items-center gap-4">
        <Doodle
          className="size-20 shrink-0"
          mood={scanned && now.matchingEnabled ? "hi" : "asleep"}
        />
        <div>
          <h2 className="lettering text-2xl text-ink">Your face</h2>
          <p className="text-sm text-ink-2">
            {scanned
              ? now.matchingEnabled
                ? "We know what you look like."
                : "We're not looking for you."
              : "You haven't scanned it, so we don't have anything saved."}
          </p>
        </div>
      </div>
      {scanned ? (
        <div className="mt-2">
          {row(
            "matchingEnabled",
            "Use my scan to find me",
            "For Includes me and Blur me.",
          )}
          {row(
            "autoSuggestionsEnabled",
            "Keep looking for me",
            "In every album you join.",
            { disabled: !now.matchingEnabled },
          )}
          <Button
            variant="danger"
            className="mt-3"
            onClick={() => setForgetting(true)}
          >
            Delete my scan
          </Button>
        </div>
      ) : null}
      {forgetting ? (
        <ConfirmDialog
          title="Forget your face?"
          confirm="Forget it"
          cancel="Keep it"
          pending="Forgetting"
          wait={0}
          onClose={() => setForgetting(false)}
          onConfirm={async () => {
            const result = await deleteAllFaceData();
            if (result.success) setScanned(false);
            return result;
          }}
        >
          We'll delete your scan and any guesses you haven't checked, and stop
          blurring you in new photos. Tags and blurs you already have stay.
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
