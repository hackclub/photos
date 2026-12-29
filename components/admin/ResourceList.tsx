"use client";

import { IconPhoto, IconTrash } from "@tabler/icons-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SelectField } from "@/components/admin/form";
import { RowMenu } from "@/components/admin/RowMenu";
import { Photo } from "@/components/photos/Photo";
import { AdminSearch, AdminToolbar } from "@/components/ui/AdminPageLayout";
import { buttonClass } from "@/components/ui/button-class";
import ConfirmModal from "@/components/ui/ConfirmModal";
import { Button, EmptyState } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { notify } from "@/components/ui/notify";
import { logger } from "@/lib/client-logger";

export interface ResourceRow {
  id: string;
  name: string;
  viewHref: string;
  editHref: string;
  visibility: "public" | "unlisted" | "auth_required";
  thumbnailUrl: string | null;
  meta: string;
  count: number;
  countLabel: string;
  size: string;
  extra?: string;
}

const VISIBILITY_LABEL = {
  public: "Public",
  unlisted: "Unlisted",
  auth_required: "Members only",
} as const;

export function ResourceList({
  rows,
  noun,
  nounPlural,
  createHref,
  deleteOne,
  deleteWarning,
}: {
  rows: ResourceRow[];
  noun: string;
  nounPlural: string;
  createHref: string;
  deleteOne: (id: string) => Promise<unknown>;
  deleteWarning: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [visibility, setVisibility] = useState("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pendingDelete, setPendingDelete] = useState<string[] | null>(null);
  const [deleting, setDeleting] = useState(false);

  const q = query.toLowerCase();
  const shown = rows.filter(
    (row) =>
      (visibility === "all" || row.visibility === visibility) &&
      (row.name.toLowerCase().includes(q) ||
        row.meta.toLowerCase().includes(q)),
  );
  const allSelected =
    shown.length > 0 && shown.every((r) => selected.has(r.id));

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  const confirmDelete = async () => {
    if (!pendingDelete || pendingDelete.length === 0) return;
    setDeleting(true);
    try {
      for (const id of pendingDelete) await deleteOne(id);
      setSelected(new Set());
      router.refresh();
    } catch (error) {
      logger.error(`Error deleting ${nounPlural}:`, error);
      notify(`Couldn't delete all of them. Try again.`);
    } finally {
      setDeleting(false);
      setPendingDelete(null);
    }
  };

  const deleteCount = pendingDelete?.length ?? 0;
  const deleteName =
    deleteCount === 1
      ? rows.find((r) => r.id === pendingDelete?.[0])?.name
      : "";

  return (
    <div>
      <AdminToolbar>
        <AdminSearch
          placeholder={`Search ${nounPlural}...`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="flex items-center gap-2">
          <SelectField
            aria-label="Filter by visibility"
            value={visibility}
            onChange={(e) => setVisibility(e.target.value)}
            className="w-44"
          >
            <option value="all">All visibility</option>
            <option value="public">Public</option>
            <option value="unlisted">Unlisted</option>
            <option value="auth_required">Members only</option>
          </SelectField>
          {selected.size > 0 ? (
            <Button
              variant="danger"
              onClick={() => setPendingDelete([...selected])}
              disabled={deleting}
            >
              <IconTrash size={16} stroke={1.75} />
              Delete {selected.size}
            </Button>
          ) : null}
        </div>
      </AdminToolbar>

      {shown.length === 0 ? (
        <div className="rounded-panel bg-surface">
          <EmptyState
            title={
              rows.length === 0
                ? `No ${nounPlural} yet`
                : `No matching ${nounPlural}`
            }
            description={
              rows.length === 0
                ? undefined
                : "Try adjusting your search or filter."
            }
            action={
              rows.length === 0 ? (
                <Link
                  prefetch={false}
                  href={createHref}
                  className={buttonClass("primary")}
                >
                  Create {noun}
                </Link>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="rounded-panel bg-surface text-sm">
          <div className="sticky top-11 z-10 flex items-center gap-3 rounded-t-panel border-b border-line bg-canvas px-4 py-2 text-[13px] text-ink-2">
            <input
              type="checkbox"
              aria-label="Select all"
              checked={allSelected}
              onChange={() =>
                setSelected(
                  allSelected ? new Set() : new Set(shown.map((r) => r.id)),
                )
              }
              className="size-4 accent-accent"
            />
            <span className="flex-1">Name</span>
            <span className="hidden w-28 md:block">Visibility</span>
            <span className="hidden w-28 text-right sm:block">Photos</span>
            <span className="hidden w-20 text-right md:block">Size</span>
            <span className="w-8" />
          </div>
          <div className="divide-y divide-line">
            {shown.map((row) => (
              <div
                key={row.id}
                className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-surface"
              >
                <input
                  type="checkbox"
                  aria-label={`Select ${row.name}`}
                  checked={selected.has(row.id)}
                  onChange={() => toggle(row.id)}
                  className="size-4 accent-accent"
                />
                <Link
                  prefetch={false}
                  href={row.editHref}
                  className="flex min-w-0 flex-1 items-center gap-3"
                >
                  <div className="size-10 shrink-0 overflow-hidden rounded-md bg-raised">
                    {row.thumbnailUrl ? (
                      <Photo
                        src={row.thumbnailUrl}
                        alt=""
                        className="size-full"
                      />
                    ) : (
                      <div className="flex size-full items-center justify-center text-ink-3">
                        <IconPhoto size={16} stroke={1.5} />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink">{row.name}</p>
                    {row.meta ? (
                      <p className="truncate text-[13px] text-ink-2">
                        {row.meta}
                      </p>
                    ) : null}
                  </div>
                </Link>
                <span className="hidden w-28 text-ink-2 md:block">
                  {VISIBILITY_LABEL[row.visibility]}
                </span>
                <span className="hidden w-28 text-right tabular-nums text-ink-2 sm:block">
                  {row.count.toLocaleString()}
                </span>
                <span className="hidden w-20 text-right tabular-nums text-ink-3 md:block">
                  {row.size}
                </span>
                <div className="flex w-8 justify-end">
                  <RowMenu
                    label={`Actions for ${row.name}`}
                    items={[
                      { label: "View", href: row.viewHref },
                      { label: "Edit", href: row.editHref },
                      {
                        label: "Delete",
                        danger: true,
                        onSelect: () => setPendingDelete([row.id]),
                      },
                    ]}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
        disabled={deleting}
        title={`Delete ${deleteCount > 1 ? nounPlural : noun}`}
        message={
          deleteCount === 1
            ? `Delete "${deleteName}"? ${deleteWarning}`
            : `Delete ${deleteCount} ${nounPlural}? ${deleteWarning}`
        }
        confirmText={
          deleting ? <LoadingSpinner size="sm" label="Deleting…" /> : "Delete"
        }
      />
    </div>
  );
}
