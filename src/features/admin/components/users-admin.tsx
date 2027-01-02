"use client";

import Link from "next/link";
import { useState } from "react";
import { profileOf } from "@/components/layout/nav";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Field, SearchInput, Switch, Textarea } from "@/components/ui/field";
import { MenuItem, RowMenu } from "@/components/ui/menu";
import { Segmented } from "@/components/ui/segmented";
import { Table } from "@/components/ui/table";
import {
  banUser,
  deleteUser,
  impersonateUser,
  setGlobalAdmin,
  unbanUser,
  undoMigration,
} from "@/features/admin/actions";
import type { AdminUser } from "@/features/admin/queries";
import { cn } from "@/lib/cn";
import { formatBytes } from "@/lib/format";
import { formatDay } from "@/lib/time";
import { EditUserDialog } from "./edit-user-dialog";
import { MergeDialog } from "./merge-dialog";

const PAGE = 50;
const isVerified = (user: AdminUser) => user.verificationStatus === "verified";

const FILTERS = {
  all: { label: "All", match: () => true },
  admin: { label: "Admins", match: (user: AdminUser) => user.isGlobalAdmin },
  verified: { label: "Verified", match: isVerified },
  banned: { label: "Banned", match: (user: AdminUser) => user.isBanned },
};
type Filter = keyof typeof FILTERS;
type Doing =
  | "edit"
  | "merge"
  | "impersonate"
  | "unmigrate"
  | "admin"
  | "ban"
  | "unban"
  | "delete";

const describe = (user: AdminUser) =>
  [
    user.isGlobalAdmin && "Admin",
    user.migrationMode && `Migrated (${user.migrationMode})`,
    isVerified(user)
      ? "Verified"
      : user.verificationStatus === "needs_submission" && "Pending",
  ]
    .filter(Boolean)
    .join(" · ") || "None";

export function UsersAdmin({ users }: { users: AdminUser[] }) {
  const [text, setText] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [limit, setLimit] = useState(PAGE);
  const [target, setTarget] = useState<{
    user: AdminUser;
    doing: Doing;
  } | null>(null);

  const words = text.trim().toLowerCase();
  const found = users.filter(
    (user) =>
      FILTERS[filter].match(user) &&
      [
        user.displayName,
        user.name,
        user.handle,
        user.email,
        user.slackId,
        user.migrationMode,
      ]
        .join(" ")
        .toLowerCase()
        .includes(words),
  );

  return (
    <>
      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center">
        <SearchInput
          label="Search by name, email or Slack ID"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <Segmented
          value={filter}
          onChange={setFilter}
          className="self-start"
          options={(Object.keys(FILTERS) as Filter[]).map((value) => ({
            value,
            label: `${FILTERS[value].label} ${users.filter(FILTERS[value].match).length}`,
          }))}
        />
      </div>
      <Table
        rows={found.slice(0, limit)}
        empty={{
          title: "Nobody like that",
          description: "Try another search or filter.",
        }}
        columns={[
          {
            label: "User",
            cell: (user) => (
              <Link
                prefetch={false}
                href={profileOf(user)}
                className="flex items-center gap-3"
              >
                <Avatar user={{ ...user, name: user.displayName }} size="sm" />
                <span className="min-w-0">
                  <span
                    className={cn(
                      "block truncate font-medium",
                      user.isBanned && "text-ink-3",
                    )}
                  >
                    {user.name}
                    {user.handle ? (
                      <span className="ml-1.5 font-normal text-ink-3">
                        @{user.handle}
                      </span>
                    ) : null}
                  </span>
                  <span className="block truncate text-[13px] text-ink-2">
                    {user.email}
                  </span>
                </span>
              </Link>
            ),
          },
          {
            label: "Status",
            className: "hidden whitespace-nowrap text-xs md:table-cell",
            cell: (user) => (
              <>
                {user.isBanned ? (
                  <p
                    className="text-danger"
                    title={user.banReason ?? undefined}
                  >
                    Banned{user.bannedBy ? ` by @${user.bannedBy}` : null}
                  </p>
                ) : (
                  <p>{describe(user)}</p>
                )}
                {user.migratedTo ? (
                  <p className="text-ink-3">To @{user.migratedTo}</p>
                ) : null}
              </>
            ),
          },
          {
            label: "Photos",
            className: "hidden text-right tabular-nums sm:table-cell",
            cell: (user) => user.photoCount.toLocaleString("en-US"),
          },
          {
            label: "Storage",
            className:
              "hidden whitespace-nowrap text-right tabular-nums lg:table-cell",
            cell: (user) => formatBytes(user.size),
          },
          {
            label: "Joined",
            className:
              "hidden whitespace-nowrap text-right tabular-nums lg:table-cell",
            cell: (user) => formatDay(user.createdAt),
          },
        ]}
        menu={(user) => {
          const start = (doing: Doing) => () => setTarget({ user, doing });
          return (
            <RowMenu label={`Actions for ${user.name}`}>
              <MenuItem onClick={start("edit")}>Edit</MenuItem>
              <MenuItem onClick={start("merge")}>
                Merge into another user
              </MenuItem>
              <MenuItem onClick={start("impersonate")}>Impersonate</MenuItem>
              {user.migrationMode ? (
                <MenuItem onClick={start("unmigrate")}>
                  Disable migration
                </MenuItem>
              ) : null}
              <MenuItem onClick={start("admin")}>
                {user.isGlobalAdmin ? "Remove admin" : "Make admin"}
              </MenuItem>
              {user.isBanned ? (
                <MenuItem onClick={start("unban")}>Unban</MenuItem>
              ) : (
                <MenuItem
                  danger
                  disabled={user.isGlobalAdmin}
                  onClick={start("ban")}
                >
                  Ban
                </MenuItem>
              )}
              <MenuItem
                danger
                disabled={user.isGlobalAdmin}
                onClick={start("delete")}
              >
                Delete
              </MenuItem>
            </RowMenu>
          );
        }}
        footer={
          found.length > limit ? (
            <>
              Showing {limit} of {found.length}
              <Button size="sm" onClick={() => setLimit(limit + PAGE)}>
                Show more
              </Button>
            </>
          ) : undefined
        }
      />
      {target ? (
        <UserDialog {...target} onClose={() => setTarget(null)} />
      ) : null}
    </>
  );
}

function UserDialog({
  user,
  doing,
  onClose,
}: {
  user: AdminUser;
  doing: Doing;
  onClose: () => void;
}) {
  const name = <strong className="text-ink">{user.name}</strong>;
  switch (doing) {
    case "edit":
      return <EditUserDialog user={user} onClose={onClose} />;
    case "merge":
      return <MergeDialog user={user} onClose={onClose} />;
    case "ban":
      return <BanDialog user={user} onClose={onClose} />;
    case "unban":
      return (
        <ConfirmDialog
          title="Unban them?"
          confirm="Unban"
          pending="Unbanning…"
          danger={false}
          onClose={onClose}
          onConfirm={() => unbanUser(user.id)}
        >
          {name} can sign in and use everything again.
        </ConfirmDialog>
      );
    case "delete":
      return (
        <ConfirmDialog
          title="Delete this user?"
          confirm="Delete user"
          pending="Deleting…"
          onClose={onClose}
          onConfirm={() => deleteUser(user.id)}
        >
          Everything {name} has goes too: photos, comments, likes and their
          profile. Nobody can get it back.
        </ConfirmDialog>
      );
    case "impersonate":
      return (
        <ConfirmDialog
          title="Sign in as them?"
          confirm="Impersonate"
          pending="Switching…"
          onClose={onClose}
          onConfirm={async () => {
            const result = await impersonateUser(user.id);
            if (result.success) window.location.assign("/");
            return result;
          }}
        >
          You'll be {name} until you sign out. Then sign in again to get your
          own account back.
        </ConfirmDialog>
      );
    case "admin":
      return (
        <ConfirmDialog
          title={user.isGlobalAdmin ? "Remove admin?" : "Make them an admin?"}
          confirm={user.isGlobalAdmin ? "Remove admin" : "Make admin"}
          pending="One moment"
          danger={user.isGlobalAdmin}
          onClose={onClose}
          onConfirm={() => setGlobalAdmin(user.id, !user.isGlobalAdmin)}
        >
          {user.isGlobalAdmin ? (
            <>{name} won't be able to manage everything anymore.</>
          ) : (
            <>
              {name} gets to manage all users, albums, photos and settings, and
              sees every private album.
            </>
          )}
        </ConfirmDialog>
      );
    case "unmigrate":
      return (
        <ConfirmDialog
          title="Disable the migration?"
          confirm="Disable it"
          pending="Disabling…"
          onClose={onClose}
          onConfirm={() => undoMigration(user.id)}
        >
          {name} can sign in to this account again. What was moved to the other
          one stays there.
        </ConfirmDialog>
      );
  }
}

function BanDialog({
  user,
  onClose,
}: {
  user: AdminUser;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [deleteContent, setDeleteContent] = useState(true);
  return (
    <ConfirmDialog
      title={`Ban ${user.name}?`}
      confirm="Ban user"
      pending="Banning…"
      onClose={onClose}
      onConfirm={() => banUser(user.id, { reason, deleteContent })}
    >
      <Switch
        label="Delete everything they added"
        hint="All their photos and videos, for good."
        checked={deleteContent}
        onChange={setDeleteContent}
      />
      <Field label="Why" optional>
        <Textarea
          value={reason}
          maxLength={1000}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
    </ConfirmDialog>
  );
}
