"use client";

import { IconTrash } from "@tabler/icons-react";
import { type ReactNode, useState } from "react";
import { useViewer } from "@/components/layout/viewer-provider";
import { Avatar } from "@/components/ui/avatar";
import { Button, IconButton } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Input, Problem } from "@/components/ui/field";
import {
  addAdmin,
  addAdminBySlackId,
  removeAdmin,
  removePendingAdmin,
} from "@/features/admin/actions";
import type { AdminsOf } from "@/features/admin/queries";
import type { AlbumKind } from "@/features/albums/input";
import { PeoplePicker } from "@/features/users/components/people-picker";
import { useAction } from "@/hooks/use-action";

function Row({
  label,
  onRemove,
  children,
}: {
  label: string;
  onRemove: () => void;
  children: ReactNode;
}) {
  return (
    <li className="flex items-center gap-3 py-2">
      {children}
      <IconButton
        label={`Remove ${label}`}
        onClick={onRemove}
        className="ml-auto text-ink-3 hover:text-danger"
      >
        <IconTrash size={16} stroke={2} />
      </IconButton>
    </li>
  );
}

/** Who runs an album or folder. Every change is saved right away. */
export function AdminsField({
  kind,
  id,
  admins,
  pendingSlackIds,
}: AdminsOf & { kind: AlbumKind; id: string }) {
  const viewer = useViewer();
  const [slackId, setSlackId] = useState("");
  const [leaving, setLeaving] = useState<string | null>(null);
  const [add, adding] = useAction(addAdmin);
  const [invite, inviting] = useAction(addAdminBySlackId, {
    onSuccess: () => setSlackId(""),
  });
  const [uninvite, uninviting] = useAction(removePendingAdmin);
  const isEmpty = admins.length + pendingSlackIds.length === 0;
  const sendInvite = () => slackId.trim() && invite(kind, id, slackId);

  return (
    <div className="space-y-4">
      <PeoplePicker
        exclude={admins.map((admin) => admin.id)}
        disabled={adding.pending}
        onPick={(person) => add(kind, id, person.id)}
      />
      <ul>
        {admins.map((admin) => (
          <Row
            key={admin.id}
            label={admin.name}
            onRemove={() => setLeaving(admin.id)}
          >
            <Avatar user={admin} />
            <div className="min-w-0">
              <p className="truncate text-[15px] font-semibold text-ink">
                {admin.name}
              </p>
              {admin.handle ? (
                <p className="truncate text-[13px] text-ink-2">
                  @{admin.handle}
                </p>
              ) : null}
            </div>
          </Row>
        ))}
        {pendingSlackIds.map((one) => (
          <Row key={one} label={one} onRemove={() => uninvite(kind, id, one)}>
            <div className="min-w-0">
              <p className="truncate font-mono text-sm text-ink">{one}</p>
              <p className="text-[13px] text-ink-2">
                Gets added once they sign up
              </p>
            </div>
          </Row>
        ))}
      </ul>
      {isEmpty ? <p className="text-[13px] text-ink-2">Nobody yet.</p> : null}
      <Problem>{adding.error ?? inviting.error ?? uninviting.error}</Problem>
      {viewer?.isGlobalAdmin ? (
        <div>
          <p className="text-[15px] font-semibold text-ink">
            Not on Hack Club Photos yet?
          </p>
          <p className="mb-2.5 mt-0.5 text-pretty text-sm text-ink-2">
            Add their Slack ID. As soon as they sign up to Hack Club Photos,
            they get added here on their own.
          </p>
          <div className="flex items-center gap-2">
            <Input
              value={slackId}
              onChange={(event) => setSlackId(event.target.value)}
              // This is inside of the album's own form.
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                void sendInvite();
              }}
              aria-label="Slack ID"
              placeholder="Slack ID, like U062UG485EE"
              className="font-mono"
            />
            <Button
              onClick={sendInvite}
              disabled={!slackId.trim()}
              pending={inviting.pending && "Adding…"}
            >
              Add
            </Button>
          </div>
        </div>
      ) : null}
      {leaving ? (
        <ConfirmDialog
          title="Remove this admin?"
          confirm="Remove"
          pending="Removing"
          wait={0}
          onClose={() => setLeaving(null)}
          onConfirm={() => removeAdmin(kind, id, leaving)}
        >
          They can't change this {kind === "event" ? "album" : "folder"}{" "}
          anymore.
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
