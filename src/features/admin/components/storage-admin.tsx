"use client";

import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { notify } from "@/components/ui/notify";
import { EmptyState, Section } from "@/components/ui/page";
import { Spinner } from "@/components/ui/spinner";
import { Meter, Table } from "@/components/ui/table";
import { deleteGhostFiles, repairExif } from "@/features/admin/actions";
import { useQuery } from "@/hooks/use-query";
import { formatBytes } from "@/lib/format";
import type { QueryOutput } from "@/lib/query";

const KINDS = {
  photos: { label: "Photos and videos", shade: "bg-ink" },
  thumbnails: { label: "Thumbnails", shade: "bg-ink/70" },
  exports: { label: "Exports", shade: "bg-ink/50" },
  banners: { label: "Banners", shade: "bg-ink/35" },
  other: { label: "Other", shade: "bg-ink/20" },
};
type Kind = keyof typeof KINDS;
const TOP = 10;

const number = (value: number) => value.toLocaleString("en-US");
const RIGHT = "whitespace-nowrap text-right tabular-nums";

export function StorageAdmin() {
  const { data, error, refresh } = useQuery("storageStats", undefined);
  return (
    <div className="space-y-8">
      {data ? (
        <Usage stats={data} />
      ) : error ? (
        <EmptyState
          title="Couldn't read the storage"
          action={<Button onClick={refresh}>Try again</Button>}
        />
      ) : (
        <div className="flex h-64 items-center justify-center">
          <Spinner size="lg" label="Counting files" />
        </div>
      )}
      <Section
        title="Maintenance"
        description="These go through all files and can take a few minutes."
      >
        <div className="flex flex-wrap gap-2">
          <LongJob
            label="Delete ghost files"
            question="Files that don't belong to any photo get deleted. This can't be undone."
            step={(cursor) => deleteGhostFiles(cursor)}
          />
          <LongJob
            label="Read metadata again"
            question="Reads dates, places and cameras from every photo and video again, and fixes what's wrong."
            step={(cursor) => repairExif(cursor)}
          />
        </div>
      </Section>
    </div>
  );
}

function Usage({ stats }: { stats: QueryOutput<"storageStats"> }) {
  const { total, groups } = stats;
  const kinds = (Object.keys(KINDS) as Kind[]).map((kind) => ({
    id: kind,
    ...KINDS[kind],
    ...groups[kind],
    share: groups[kind].size / (total.size || 1),
  }));
  const biggest = stats.albums[0]?.size || 1;
  return (
    <>
      <Section
        title="Usage"
        actions={
          <p className="text-sm tabular-nums text-ink-2">
            {formatBytes(total.size)} · {number(total.count)} files
          </p>
        }
      >
        <div className="mb-3 flex h-2 overflow-hidden rounded-full bg-raised">
          {kinds.map((kind) => (
            <span
              key={kind.id}
              title={`${kind.label}: ${formatBytes(kind.size)}`}
              className={kind.shade}
              style={{ width: `${kind.share * 100}%` }}
            />
          ))}
        </div>
        <Table
          rows={kinds}
          sticky={false}
          empty={{ title: "No files" }}
          columns={[
            {
              label: "Kind",
              cell: (kind) => (
                <span className="flex items-center gap-2">
                  <span className={`size-2 rounded-full ${kind.shade}`} />
                  {kind.label}
                </span>
              ),
            },
            {
              label: "Files",
              className: RIGHT,
              cell: (kind) => number(kind.count),
            },
            {
              label: "Size",
              className: RIGHT,
              cell: (kind) => formatBytes(kind.size),
            },
            {
              label: "Share",
              className: `hidden sm:table-cell ${RIGHT}`,
              cell: (kind) => `${(kind.share * 100).toFixed(1)}%`,
            },
          ]}
        />
      </Section>
      <Section title="Biggest albums">
        <Table
          rows={stats.albums.slice(0, TOP)}
          sticky={false}
          empty={{ title: "No albums yet" }}
          columns={[
            {
              label: "Album",
              cell: (album) => (
                <span className="block truncate">{album.name}</span>
              ),
            },
            {
              label: "",
              className: "hidden sm:table-cell",
              cell: (album) => (
                <Meter value={album.size / biggest} className="w-32" />
              ),
            },
            {
              label: "Files",
              className: RIGHT,
              cell: (album) => number(album.count),
            },
            {
              label: "Size",
              className: RIGHT,
              cell: (album) => formatBytes(album.size),
            },
          ]}
        />
      </Section>
      <Section title="Biggest users">
        <Table
          rows={stats.people.slice(0, TOP)}
          sticky={false}
          empty={{ title: "Nobody yet" }}
          columns={[
            {
              label: "User",
              cell: (user) => (
                <span className="block truncate">{user.name}</span>
              ),
            },
            {
              label: "Of their limit",
              className: RIGHT,
              cell: ({ size, storageLimit, isGlobalAdmin }) => {
                const limit = Number(storageLimit);
                const isFree = limit < 0 || isGlobalAdmin;
                return (
                  <span className="inline-block w-44">
                    {formatBytes(size)}{" "}
                    <span className="text-ink-3">
                      / {isFree ? "Unlimited" : formatBytes(limit)}
                    </span>
                    {isFree ? null : (
                      <Meter
                        value={size / limit}
                        alarm={size / limit > 0.9}
                        className="mt-1"
                      />
                    )}
                  </span>
                );
              },
            },
            {
              label: "Files",
              className: `hidden sm:table-cell ${RIGHT}`,
              cell: (user) => number(user.count),
            },
            {
              label: "Average",
              className: `hidden md:table-cell ${RIGHT}`,
              cell: (user) => formatBytes(user.size / (user.count || 1)),
            },
          ]}
        />
      </Section>
    </>
  );
}

type Step = (cursor?: string) => Promise<{
  success: boolean;
  error?: string;
  nextCursor?: string;
  [count: string]: unknown;
}>;

/** Runs a job bit by bit, because no single request may take that long. */
function LongJob({
  label,
  question,
  step,
}: {
  label: string;
  question: ReactNode;
  step: Step;
}) {
  const [asking, setAsking] = useState(false);
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const describe = (all: Record<string, number>) =>
    Object.entries(all)
      .map(([name, count]) => `${number(count)} ${name}`)
      .join(", ");

  const run = async () => {
    const all: Record<string, number> = {};
    setCounts(all);
    try {
      let cursor: string | undefined;
      do {
        const result = await step(cursor);
        if (!result.success) throw new Error(result.error);
        for (const [name, count] of Object.entries(result)) {
          if (typeof count === "number") all[name] = (all[name] ?? 0) + count;
        }
        setCounts({ ...all });
        cursor = result.nextCursor;
      } while (cursor);
      notify(`Done: ${describe(all)}.`);
    } catch (error) {
      notify(error instanceof Error ? error.message : "That didn't work.");
    }
    setCounts(null);
  };
  return (
    <>
      <Button
        onClick={() => setAsking(true)}
        pending={counts && (describe(counts) || "Starting")}
      >
        {label}
      </Button>
      {asking ? (
        <ConfirmDialog
          title={`${label}?`}
          confirm="Go"
          wait={0}
          onClose={() => setAsking(false)}
          // It goes on in the button.
          onConfirm={() => void run()}
        >
          {question}
        </ConfirmDialog>
      ) : null}
    </>
  );
}
