"use client";

import { useState } from "react";
import { ConfirmDialog } from "@/components/ui/dialog";
import { SearchInput } from "@/components/ui/field";
import { MenuItem, RowMenu } from "@/components/ui/menu";
import { Table } from "@/components/ui/table";
import type { AdminApiKey } from "@/features/admin/queries";
import { revokeApiKey } from "@/features/developer/actions";
import { cn } from "@/lib/cn";
import { formatDay, formatDayAndTime } from "@/lib/time";
import { toPublicUser } from "@/lib/user-display";
import { Person } from "./person";

export function ApiKeysAdmin({ keys }: { keys: AdminApiKey[] }) {
  const [text, setText] = useState("");
  const [doomed, setDoomed] = useState<AdminApiKey | null>(null);
  const shown = keys.filter(({ id, name, note, user }) =>
    [id, name, note, user.handle, user.preferredName]
      .join(" ")
      .toLowerCase()
      .includes(text.trim().toLowerCase()),
  );
  return (
    <>
      <SearchInput
        label="Search by name, note, user or ID"
        value={text}
        onChange={(event) => setText(event.target.value)}
        className="mb-4"
      />
      <Table
        rows={shown}
        empty={{ title: "No keys like that" }}
        columns={[
          {
            label: "Key",
            cell: ({ id, name, note, isRevoked }) => (
              <>
                <p className="truncate">
                  <span className={cn(isRevoked && "text-ink-3 line-through")}>
                    {name || "No name"}
                  </span>
                  {isRevoked ? (
                    <span className="ml-2 text-xs text-danger">Revoked</span>
                  ) : null}
                </p>
                <p className="truncate text-[13px] text-ink-2">{note || id}</p>
              </>
            ),
          },
          {
            label: "User",
            className: "hidden md:table-cell",
            cell: ({ user }) => <Person user={toPublicUser(user)} />,
          },
          {
            label: "Can",
            className: "hidden whitespace-nowrap sm:table-cell",
            cell: ({ isAdmin, canUpload }) =>
              isAdmin ? "Do everything" : canUpload ? "Upload" : "Look",
          },
          {
            label: "Last used",
            className: "hidden whitespace-nowrap lg:table-cell",
            cell: ({ lastUsedAt, createdAt }) => (
              <>
                <p>{lastUsedAt ? formatDayAndTime(lastUsedAt) : "Never"}</p>
                <p className="text-[13px] text-ink-3">
                  Made {formatDay(createdAt)}
                </p>
              </>
            ),
          },
        ]}
        menu={(key) =>
          key.isRevoked ? null : (
            <RowMenu label={`Actions for ${key.name || "this key"}`}>
              <MenuItem danger onClick={() => setDoomed(key)}>
                Revoke
              </MenuItem>
            </RowMenu>
          )
        }
      />
      {doomed ? (
        <ConfirmDialog
          title="Revoke this key?"
          confirm="Revoke it"
          pending="Revoking…"
          onClose={() => setDoomed(null)}
          onConfirm={() => revokeApiKey(doomed.id)}
        >
          Anything using "{doomed.name || "it"}" stops working right away.
        </ConfirmDialog>
      ) : null}
    </>
  );
}
