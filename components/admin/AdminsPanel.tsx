"use client";
import LoadingSpinner from "@/components/ui/LoadingSpinner";

import { IconTrash } from "@tabler/icons-react";
import { useState } from "react";
import { inputClass } from "@/components/admin/form";
import { Button } from "@/components/ui/kit";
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
  note,
}: {
  admins: AdminRow[];
  pendingAdmins: { id: string; slackId: string }[];
  isGlobalAdmin: boolean;
  addingAdmin: boolean;
  onAddUser: (user: { id: string; name: string }) => void;
  onAddPending: (slackId: string) => Promise<boolean>;
  onRemoveUser: (userId: string) => void;
  onRemovePending: (slackId: string) => void;
  note: string;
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
        placeholder="Search people to add as admin..."
        isLoading={addingAdmin}
      />

      <div
        className={cn(
          "divide-y divide-line rounded-ctl border border-line",
          admins.length === 0 && pendingAdmins.length === 0 && "hidden",
        )}
      >
        {admins.map((admin) => (
          <div
            key={admin.id}
            className="flex items-center justify-between gap-3 px-3.5 py-2.5"
          >
            <div className="min-w-0">
              <p className="truncate text-sm text-ink">{admin.user.name}</p>
              {admin.user.handle ? (
                <p className="truncate text-xs text-ink-3">
                  @{admin.user.handle}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => onRemoveUser(admin.userId)}
              aria-label={`Remove ${admin.user.name}`}
              title="Remove admin"
              className="inline-flex size-8 items-center justify-center rounded-full text-ink-3 transition-colors hover:bg-raised hover:text-red-400"
            >
              <IconTrash size={16} stroke={1.75} />
            </button>
          </div>
        ))}
        {pendingAdmins.map((admin) => (
          <div
            key={admin.id}
            className="flex items-center justify-between gap-3 px-3.5 py-2.5"
          >
            <div className="min-w-0">
              <p className="truncate font-mono text-sm text-ink">
                {admin.slackId}
              </p>
              <p className="text-xs text-ink-3">Pending sign-up</p>
            </div>
            <button
              type="button"
              onClick={() => onRemovePending(admin.slackId)}
              aria-label={`Remove pending admin ${admin.slackId}`}
              title="Remove pending admin"
              className="inline-flex size-8 items-center justify-center rounded-full text-ink-3 transition-colors hover:bg-raised hover:text-red-400"
            >
              <IconTrash size={16} stroke={1.75} />
            </button>
          </div>
        ))}
      </div>
      {admins.length === 0 && pendingAdmins.length === 0 ? (
        <p className="text-xs text-ink-3">No admins assigned yet.</p>
      ) : null}

      {isGlobalAdmin ? (
        <div>
          <p className="mb-1.5 text-[13px] font-medium text-ink-2">
            Add by Slack ID
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={slackId}
              onChange={(e) => setSlackId(e.target.value)}
              placeholder="U062UG485EE"
              className={cn(inputClass, "flex-1 font-mono")}
            />
            <Button
              onClick={submitPending}
              disabled={adding || !slackId.trim()}
            >
              {adding ? <LoadingSpinner size="sm" label="Adding…" /> : "Add"}
            </Button>
          </div>
          <p className="mt-1.5 text-xs text-ink-3">
            Grants access before the person has signed up. It is claimed
            automatically when their account appears.
          </p>
        </div>
      ) : null}

      <p className="text-xs text-ink-3">{note}</p>
    </div>
  );
}
