"use client";

import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { SearchInput } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { Table } from "@/components/ui/table";
import { useAction } from "@/hooks/use-action";
import { useDebounced } from "@/hooks/use-debounced";
import { useQuery } from "@/hooks/use-query";
import { cn } from "@/lib/cn";
import { type QueryOutput, query } from "@/lib/query";

type Entry = QueryOutput<"auditLog">["entries"][number];

/** What people call these, and what the database does. */
const RESOURCES: Record<string, string> = { event: "album", series: "folder" };
const resourceOf = (entry: Entry) =>
  RESOURCES[entry.resourceType] ?? entry.resourceType;
const timeOf = (entry: Entry) => entry.createdAt.slice(0, 19).replace("T", " ");

const Action = ({ entry }: { entry: Entry }) => (
  <span
    className={cn(
      "text-ink",
      ["delete", "ban"].includes(entry.action) && "text-danger",
    )}
  >
    {entry.action}
  </span>
);

export function AuditLog() {
  const [text, setText] = useState("");
  const wanted = useDebounced(text.trim(), 300);
  const { data, setData, loading, error } = useQuery("auditLog", {
    text: wanted,
    offset: 0,
  });
  const [more, { pending }] = useAction(
    async () => {
      const offset = data?.entries.length ?? 0;
      const next = await query("auditLog", { text: wanted, offset });
      setData((now) => ({
        total: next.total,
        entries: [...(now?.entries ?? []), ...next.entries],
      }));
    },
    { toast: true },
  );
  const [open, setOpen] = useState<Entry | null>(null);
  const entries = data?.entries ?? [];

  return (
    <>
      <SearchInput
        label="Search actions, things, addresses"
        value={text}
        onChange={(event) => setText(event.target.value)}
        busy={loading ? <Spinner size="sm" /> : null}
        className="mb-4"
      />
      {data || error ? (
        <Table
          rows={entries}
          onRow={setOpen}
          empty={{ title: error ?? "Nothing like that" }}
          columns={[
            {
              label: "What",
              cell: (entry) => (
                <span className="block truncate">
                  <Action entry={entry} /> {resourceOf(entry)}{" "}
                  <span className="font-mono text-[13px] text-ink-3">
                    {entry.resourceId?.slice(0, 8)}
                  </span>
                </span>
              ),
            },
            {
              label: "Who",
              className: "whitespace-nowrap",
              cell: (entry) => entry.user.name,
            },
            {
              label: "When (UTC)",
              className:
                "hidden whitespace-nowrap font-mono text-[13px] sm:table-cell",
              cell: timeOf,
            },
          ]}
          footer={
            <>
              Showing {entries.length} of {data?.total ?? 0}
              {data && entries.length < data.total ? (
                <Button
                  size="sm"
                  onClick={more}
                  pending={pending && "Loading…"}
                >
                  Show more
                </Button>
              ) : null}
            </>
          }
        />
      ) : (
        <div className="flex h-64 items-center justify-center">
          <Spinner size="lg" />
        </div>
      )}
      {open ? <EntryDialog entry={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <dt className="text-[13px]">{label}</dt>
    <dd className="break-words text-ink">{children}</dd>
  </div>
);

function EntryDialog({
  entry,
  onClose,
}: {
  entry: Entry;
  onClose: () => void;
}) {
  const details = (entry.details ?? {}) as Record<string, unknown>;
  return (
    <Dialog
      size="md"
      onClose={onClose}
      title={
        <span className="capitalize">
          {entry.action} {resourceOf(entry)}
        </span>
      }
    >
      <dl className="grid gap-4 sm:grid-cols-2">
        <Row label="Who">
          {entry.user.name}
          <br />
          <span className="text-sm text-ink-2">{entry.user.email}</span>
        </Row>
        <Row label="When">{timeOf(entry)} UTC</Row>
        <Row label="ID">
          <span className="font-mono text-sm">
            {entry.resourceId ?? "None"}
          </span>
        </Row>
        {details.apiKeyId ? (
          <Row label="With the API key">
            {String(details.apiKeyName ?? details.apiKeyId)}
          </Row>
        ) : null}
        <Row label="Address">{entry.ipAddress ?? "Unknown"}</Row>
        <Row label="Browser">
          <span className="text-sm">{entry.userAgent ?? "Unknown"}</span>
        </Row>
      </dl>
      <pre className="mt-4 overflow-x-auto whitespace-pre-wrap break-words rounded-ctl bg-raised p-3 font-mono text-xs text-ink">
        {JSON.stringify(entry.details, null, 2)}
      </pre>
    </Dialog>
  );
}
