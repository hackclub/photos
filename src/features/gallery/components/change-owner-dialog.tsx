"use client";

import { type FormEvent, useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Problem, Switch } from "@/components/ui/field";
import { reserveMedia, transferMedia } from "@/features/admin/actions";
import { PeoplePicker } from "@/features/users/components/people-picker";
import { useAction } from "@/hooks/use-action";
import { query } from "@/lib/query";
import { parseSlackIds } from "@/lib/slack-id";
import type { PublicUser } from "@/lib/user-display";

/** Gives photos to someone else, or puts them aside until they sign up. */
export function ChangeOwnerDialog({
  mediaIds,
  onClose,
  onDone,
}: {
  mediaIds: string[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [owner, setOwner] = useState<PublicUser | null>(null);
  const [slackId, setSlackId] = useState("");
  /** A Slack ID nobody here has. */
  const [unknown, setUnknown] = useState<string | null>(null);
  const [hideOwner, setHideOwner] = useState(false);

  const [find, finding] = useAction(async () => {
    const [id] = parseSlackIds(slackId);
    if (!id) return { success: false, error: "That isn't a Slack ID." };
    const [found] = await query("peopleBySlackId", [id]);
    setOwner(found ?? null);
    setUnknown(found ? null : id);
  });
  const [give, giving] = useAction(
    async () => {
      if (owner) return transferMedia(mediaIds, owner.id);
      if (unknown) return reserveMedia(mediaIds, unknown, hideOwner);
    },
    { onSuccess: onDone },
  );
  const lookUp = (event: FormEvent) => {
    event.preventDefault();
    void find();
  };

  return (
    <Dialog
      title="Change owner"
      onClose={onClose}
      locked={giving.pending}
      className="space-y-5"
      footer={
        <Button
          variant="primary"
          className="w-full"
          disabled={!owner && !unknown}
          pending={giving.pending && "Handing over"}
          onClick={() => give()}
        >
          {owner
            ? `Give to ${owner.name}`
            : unknown
              ? "Keep for when they sign up"
              : "Pick someone"}
        </Button>
      }
    >
      <p>
        {mediaIds.length === 1
          ? "This photo gets a new owner."
          : `These ${mediaIds.length} photos get a new owner.`}
      </p>
      <PeoplePicker
        autoFocus
        placeholder="Name or handle"
        value={owner?.name}
        onPick={(person) => {
          setOwner(person);
          setUnknown(null);
        }}
      />
      <form onSubmit={lookUp}>
        <Field
          label="Or their Slack ID"
          error={finding.error}
          hint="Works for people who aren't here yet too."
        >
          <span className="flex items-center gap-2">
            <Input
              value={slackId}
              placeholder="U062UG485EE"
              className="font-mono"
              onChange={(event) => setSlackId(event.target.value)}
            />
            <Button
              type="submit"
              disabled={!slackId.trim()}
              pending={finding.pending && "Looking"}
            >
              Look up
            </Button>
          </span>
        </Field>
      </form>
      {owner ? (
        <p className="flex items-center gap-3 rounded-ctl bg-raised p-3 font-semibold text-ink">
          <Avatar user={owner} size="sm" />
          {owner.name}
        </p>
      ) : null}
      {unknown ? (
        <div className="rounded-ctl bg-raised px-3 py-2">
          <p>
            Nobody here has <code className="text-ink">{unknown}</code> yet.
            They get the photos as soon as they sign up.
          </p>
          <Switch
            label="Hide the current owner"
            hint="Until then it says “Pending Registration”."
            checked={hideOwner}
            onChange={setHideOwner}
          />
        </div>
      ) : null}
      <Problem>{giving.error}</Problem>
    </Dialog>
  );
}
