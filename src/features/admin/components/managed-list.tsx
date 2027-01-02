"use client";

import { IconPhoto, IconTrash } from "@tabler/icons-react";
import Link from "next/link";
import { useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { SearchInput, Select } from "@/components/ui/field";
import { MenuItem, MenuLink, RowMenu } from "@/components/ui/menu";
import { Table } from "@/components/ui/table";
import { deleteEvent, deleteSeries } from "@/features/albums/actions";
import type { AlbumKind, Visibility } from "@/features/albums/input";
import { Photo } from "@/features/gallery/components/photo";
import { formatBytes } from "@/lib/format";
import { PATHS, VISIBILITY_LABELS } from "./form-parts";

export type ManagedRow = {
  id: string;
  name: string;
  slug: string;
  visibility: Visibility;
  cover: string | null;
  /** When and where, or how many albums. */
  meta: string;
  photoCount: number;
  size: number;
};

const WORDS = {
  event: {
    one: "album",
    many: "albums",
    warning: "Every photo in them is deleted too.",
  },
  series: {
    one: "folder",
    many: "folders",
    warning: "Albums inside are kept and become standalone.",
  },
};

/** All albums or folders somebody runs. */
export function ManagedList({
  kind,
  rows,
}: {
  kind: AlbumKind;
  rows: ManagedRow[];
}) {
  const [text, setText] = useState("");
  const [visibility, setVisibility] = useState("");
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [doomed, setDoomed] = useState<string[] | null>(null);
  const { one, many, warning } = WORDS[kind];
  const { page, admin } = PATHS[kind];
  const shown = rows.filter(
    (row) =>
      (!visibility || row.visibility === visibility) &&
      `${row.name} ${row.meta}`.toLowerCase().includes(text.toLowerCase()),
  );

  const remove = async () => {
    for (const id of doomed ?? []) {
      const result = await (kind === "event"
        ? deleteEvent(id)
        : deleteSeries(id));
      if (!result.success) return result;
    }
    setPicked(new Set());
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput
          label={`Search ${many}`}
          value={text}
          onChange={(event) => setText(event.target.value)}
          className="basis-60"
        />
        <Select
          aria-label="Filter by visibility"
          value={visibility}
          onChange={(event) => setVisibility(event.target.value)}
          className="w-44"
        >
          <option value="">All visibility</option>
          {Object.entries(VISIBILITY_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        {picked.size > 0 ? (
          <Button variant="danger" onClick={() => setDoomed([...picked])}>
            <IconTrash size={16} stroke={2} />
            Delete {picked.size}
          </Button>
        ) : null}
      </div>
      <Table
        rows={shown}
        selection={{ ids: picked, onChange: setPicked }}
        empty={
          rows.length > 0
            ? {
                title: `No matching ${many}`,
                description: "Try another search or filter.",
              }
            : {
                title: `No ${many} yet`,
                action: (
                  <ButtonLink variant="primary" href={`${admin}/new`}>
                    New {one}
                  </ButtonLink>
                ),
              }
        }
        columns={[
          {
            label: "Name",
            cell: (row) => (
              <Link
                prefetch={false}
                href={`${admin}/${row.id}/edit`}
                className="flex items-center gap-3"
              >
                {row.cover ? (
                  <Photo
                    src={row.cover}
                    alt=""
                    className="size-10 shrink-0 rounded-md"
                  />
                ) : (
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-raised text-ink-3">
                    <IconPhoto size={16} stroke={1.75} />
                  </span>
                )}
                <span className="min-w-0">
                  <span className="block truncate font-medium">{row.name}</span>
                  <span className="block truncate text-[13px] text-ink-2">
                    {row.meta}
                  </span>
                </span>
              </Link>
            ),
          },
          {
            label: "Visibility",
            className: "hidden whitespace-nowrap md:table-cell",
            cell: (row) => VISIBILITY_LABELS[row.visibility],
          },
          {
            label: "Photos",
            className: "hidden text-right tabular-nums sm:table-cell",
            cell: (row) => row.photoCount.toLocaleString("en-US"),
          },
          {
            label: "Size",
            className:
              "hidden whitespace-nowrap text-right tabular-nums md:table-cell",
            cell: (row) => formatBytes(row.size),
          },
        ]}
        menu={(row) => (
          <RowMenu label={`Actions for ${row.name}`}>
            <MenuLink href={`${page}/${row.slug}`}>View</MenuLink>
            <MenuLink href={`${admin}/${row.id}/edit`}>Edit</MenuLink>
            <MenuItem danger onClick={() => setDoomed([row.id])}>
              Delete
            </MenuItem>
          </RowMenu>
        )}
      />
      {doomed ? (
        <ConfirmDialog
          title={`Delete ${doomed.length === 1 ? one : many}?`}
          confirm="Delete"
          pending="Deleting…"
          onClose={() => setDoomed(null)}
          onConfirm={remove}
        >
          {doomed.length === 1
            ? `"${rows.find((row) => row.id === doomed[0])?.name}"`
            : `${doomed.length} ${many}`}{" "}
          will be gone. {warning}
        </ConfirmDialog>
      ) : null}
    </>
  );
}
