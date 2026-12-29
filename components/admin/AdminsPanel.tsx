"use client";

import { IconTrash } from "@tabler/icons-react";
import { useState } from "react";
import { inputClass } from "@/components/admin/form";
import { Button } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import UserAvatar from "@/components/ui/UserAvatar";
import UserSearch from "@/components/ui/UserSearch";
import { cn } from "@/lib/cn";
import type { PublicUser } from "@/lib/user-display";

interface AdminRow {
  id: string;
  userId: string;
  user: PublicUser;
}

/**
 * Admin management block shared by the album and folder edit forms.
 * Purely presentational: all behaviour is injected by the caller.
 */
export function AdminsPanel({
  admins,
  pendingAdmins,
  isGlobalAdmin,
  addingAdmin,
  onAddUser,
  onAddPending,
  onRemoveUser,
  onRemovePending,
}: {
  admins: AdminRow[];
  pendingAdmins: { id: string; slackId: string }[];
  isGlobalAdmin: boolean;
  addingAdmin: boolean;
  onAddUser: (user: { id: string; name: string }) => void;
  onAddPending: (slackId: string) => Promise<boolean>;
  onRemoveUser: (userId: string) => void;
  onRemovePending: (slackId: string) => void;
}) {
  const [slackId, setSlackId] = useState("");
  const [adding, setAdding] = useState(false);

  const submitPending = async () => {
    setAdding(true);
    const ok = await onAddPending(slackId);
    if (ok) setSlackId("");
    setAdding(false);
  };

  return (
    <div className="space-y-4">
      <UserSearch
        onSelectUser={onAddUser}
        excludeUserIds={admins.map((a) => a.userId)}
        placeholder="Add someone"
        isLoading={addingAdmin}
      />

      <div
        className={cn(
          "-mx-2",
          admins.length === 0 && pendingAdmins.length === 0 && "hidden",
        )}
      >
        {admins.map((admin) => (
          <div
            key={admin.id}
            className="flex items-center justify-between gap-3 rounded-ctl px-2 py-2"
          >
            <UserAvatar user={admin.user} size="md" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold text-ink">
                {admin.user.name}
              </p>
              {admin.user.handle ? (
                <p className="truncate text-[13px] text-ink-2">
                  @{admin.user.handle}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => onRemoveUser(admin.userId)}
              aria-label={`Remove ${admin.user.name}`}
              title="Remove admin"
              className="inline-flex size-10 items-center justify-center rounded-full text-ink-3 transition-colors hover:bg-raised hover:text-danger"
            >
              <IconTrash size={16} stroke={1.75} />
            </button>
          </div>
        ))}
        {pendingAdmins.map((admin) => (
          <div
            key={admin.id}
            className="flex items-center justify-between gap-3 rounded-ctl px-2 py-2"
          >
            <div className="min-w-0">
              <p className="truncate font-mono text-sm text-ink">
                {admin.slackId}
              </p>
              <p className="text-[13px] text-ink-2">
                Gets added once they sign up
              </p>
            </div>
            <button
              type="button"
              onClick={() => onRemovePending(admin.slackId)}
              aria-label={`Remove pending admin ${admin.slackId}`}
              title="Remove pending admin"
              className="inline-flex size-10 items-center justify-center rounded-full text-ink-3 transition-colors hover:bg-raised hover:text-danger"
            >
              <IconTrash size={16} stroke={1.75} />
            </button>
          </div>
        ))}
      </div>
      {admins.length === 0 && pendingAdmins.length === 0 ? (
        <p className="text-[13px] text-ink-2">Nobody yet.</p>
      ) : null}

      {isGlobalAdmin ? (
        <div>
          <p className="text-[15px] font-semibold">
            Not on Hack Club Photos yet?
          </p>
          <p className="mb-2.5 mt-0.5 text-pretty text-sm text-ink-2">
            Add their Slack ID. As soon as they sign up to Hack Club Photos,
            they get added here on their own.
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={slackId}
              onChange={(e) => setSlackId(e.target.value)}
              aria-label="Slack ID"
              placeholder="Slack ID, like U062UG485EE"
              className={cn(inputClass, "flex-1 font-mono")}
            />
            <Button
              onClick={submitPending}
              disabled={adding || !slackId.trim()}
            >
              {adding ? <LoadingSpinner size="sm" label="Adding…" /> : "Add"}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
