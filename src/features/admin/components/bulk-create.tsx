"use client";

import {
  IconArrowDown,
  IconArrowLeft,
  IconClipboard,
  IconCopy,
  IconDownload,
  IconPlus,
  IconTrash,
  IconUpload,
  IconX,
} from "@tabler/icons-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useViewer } from "@/components/layout/viewer-provider";
import { Avatar } from "@/components/ui/avatar";
import { Button, IconButton } from "@/components/ui/button";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import {
  Checkbox,
  Field,
  Input,
  Problem,
  Select,
  Textarea,
} from "@/components/ui/field";
import { notify } from "@/components/ui/notify";
import { PageHeader } from "@/components/ui/page";
import {
  type BulkRow,
  blankRow,
  COLUMNS,
  changeRow,
  fillDown,
  findProblems,
  importRows,
  TEMPLATE,
} from "@/features/admin/lib/bulk";
import { bulkCreateEvents, findTakenSlugs } from "@/features/albums/actions";
import type { Visibility } from "@/features/albums/input";
import { PlacePicker } from "@/features/map/components/place-picker";
import { PeoplePicker } from "@/features/users/components/people-picker";
import { useAction } from "@/hooks/use-action";
import { parseSlackIds } from "@/lib/slack-id";
import { slugTyping } from "@/lib/slug";
import { VISIBILITY_LABELS } from "./form-parts";

type Folder = { id: string; name: string; slug: string };

const SAVE_MS = 800;
const draftKey = (folder: Folder) => `bulk-albums-${folder.id}`;

/** What you've filled in survives closing the page. */
function useDraft(folder: Folder) {
  const [rows, setRows] = useState<BulkRow[]>([]);
  const key = draftKey(folder);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "[]");
      setRows(saved.length > 0 ? saved.map(blankRow) : [blankRow()]);
    } catch {
      setRows([blankRow()]);
    }
  }, [key]);
  useEffect(() => {
    if (rows.length === 0) return;
    const timer = setTimeout(
      () => localStorage.setItem(key, JSON.stringify(rows)),
      SAVE_MS,
    );
    return () => clearTimeout(timer);
  }, [rows, key]);
  return [rows, setRows] as const;
}

/** A spreadsheet of albums, all made at once. */
export function BulkCreate({ folder }: { folder: Folder }) {
  const router = useRouter();
  /** Only they can add people who don't have an account yet. */
  const canInvite = useViewer()?.isGlobalAdmin ?? false;
  const [rows, setRows] = useDraft(folder);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [problems, setProblems] = useState<ReadonlyMap<string, string>>(
    new Map(),
  );
  const [step, setStep] = useState<"paste" | "review" | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const change = (id: string, changes: Partial<BulkRow>) =>
    setRows((now) =>
      now.map((row) => (row.id === id ? changeRow(row, changes) : row)),
    );
  const changePicked = (changes: (row: BulkRow) => Partial<BulkRow>) =>
    setRows((now) =>
      now.map((row) =>
        picked.has(row.id) ? { ...row, ...changes(row) } : row,
      ),
    );
  const remove = (ids: ReadonlySet<string>) => {
    setRows((now) => {
      const left = now.filter((row) => !ids.has(row.id));
      return left.length > 0 ? left : [blankRow()];
    });
    setPicked((now) => now.difference(ids));
  };
  const duplicate = (row: BulkRow) =>
    setRows((now) => {
      const copy = blankRow({
        ...row,
        name: `${row.name} (Copy)`,
        slug: `${row.slug}-copy`,
      });
      return now.toSpliced(now.indexOf(row) + 1, 0, copy);
    });

  const [load, loading] = useAction(
    async (text: string) => {
      const added = await importRows(text);
      if (added.length === 0) {
        const error = `Nothing in there. Is there a column called "${COLUMNS.name}"?`;
        return { success: false, error };
      }
      const strangers = added.flatMap((row) => row.pendingSlackIds);
      if (!canInvite && strangers.length > 0) {
        notify(`Not on Hack Club Photos yet: ${strangers.join(", ")}`);
        for (const row of added) row.pendingSlackIds = [];
      }
      setRows((now) => [...now.filter((row) => row.name), ...added]);
      setStep(null);
    },
    { toast: step !== "paste" },
  );
  const [review, reviewing] = useAction(
    async () => {
      const slugs = rows.map((row) => row.slug).filter(Boolean);
      const result = await findTakenSlugs("event", slugs);
      if (!result.success) return result;
      const found = findProblems(rows, result.taken);
      setProblems(found);
      if (found.size > 0) notify("Some rows still need fixing");
      else setStep("review");
    },
    { toast: true },
  );
  const create = async () => {
    const result = await bulkCreateEvents(
      folder.id,
      rows.map(({ id: _, place, admins, pendingSlackIds, ...row }) => ({
        ...row,
        eventDate: row.eventDate || null,
        location: place.name,
        locationCity: place.city,
        locationCountry: place.country,
        latitude: place.lat,
        longitude: place.lng,
        adminUserIds: admins.map((admin) => admin.id),
        pendingAdminSlackIds: pendingSlackIds,
      })),
    );
    if (!result.success) return result;
    localStorage.removeItem(draftKey(folder));
    notify(
      [`Made ${result.created} albums`, ...result.errors.slice(0, 2)].join(
        ". ",
      ),
    );
    router.push(`/series/${folder.slug}`);
  };

  const downloadTemplate = () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([TEMPLATE], { type: "text/csv" }));
    link.download = "albums.csv";
    link.click();
  };
  const all = rows.length > 0 && picked.size === rows.length;

  return (
    <div className="pb-20">
      <PageHeader
        back={
          <Link
            prefetch={false}
            href={`/series/${folder.slug}`}
            className="inline-flex items-center gap-1.5 text-sm text-ink-2 transition-colors hover:text-ink"
          >
            <IconArrowLeft size={16} stroke={2} />
            {folder.name}
          </Link>
        }
        title="A bunch of albums"
        description={`They all go into ${folder.name}. Fill in the table, or bring a spreadsheet.`}
        actions={
          <>
            <input
              ref={file}
              type="file"
              accept=".csv"
              hidden
              onChange={async ({ target }) => {
                const text = await target.files?.[0]?.text();
                target.value = "";
                if (text) void load(text);
              }}
            />
            <Button onClick={downloadTemplate}>
              <IconDownload size={16} stroke={2} />
              Template
            </Button>
            <Button onClick={() => setStep("paste")}>
              <IconClipboard size={16} stroke={2} />
              Paste
            </Button>
            <Button
              onClick={() => file.current?.click()}
              pending={loading.pending && "Reading"}
            >
              <IconUpload size={16} stroke={2} />
              Import CSV
            </Button>
          </>
        }
      />
      <div className="px-4 sm:px-6">
        {picked.size > 0 ? (
          <BulkBar
            count={picked.size}
            onChange={changePicked}
            onFill={() => setRows((now) => fillDown(now, picked))}
            onDelete={() => remove(picked)}
          />
        ) : null}
        <div className="overflow-x-auto rounded-panel bg-surface">
          <table className="w-full min-w-[1200px] text-left text-sm">
            <thead className="text-[13px] text-ink-2 [&_th]:px-2 [&_th]:py-2 [&_th]:font-normal">
              <tr>
                <th className="w-10">
                  <Checkbox
                    aria-label="Select all"
                    className="ml-2"
                    checked={all}
                    onChange={() =>
                      setPicked(new Set(all ? [] : rows.map((row) => row.id)))
                    }
                  />
                </th>
                <th className="w-64">Name and link</th>
                <th className="w-60">Description</th>
                <th className="w-40">Date</th>
                <th className="w-60">Place</th>
                <th className="w-64">Admins</th>
                <th className="w-40">Who can see it</th>
                <th className="w-20" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((row) => (
                <Row
                  key={row.id}
                  row={row}
                  canInvite={canInvite}
                  problem={problems.get(row.id)}
                  isPicked={picked.has(row.id)}
                  onPick={() =>
                    setPicked((now) =>
                      now.symmetricDifference(new Set([row.id])),
                    )
                  }
                  onChange={(changes) => change(row.id, changes)}
                  onDuplicate={() => duplicate(row)}
                  onRemove={() => remove(new Set([row.id]))}
                />
              ))}
            </tbody>
          </table>
        </div>
        <Button
          variant="ghost"
          className="mt-3 w-full"
          onClick={() => setRows([...rows, blankRow()])}
        >
          <IconPlus size={16} stroke={2} />
          Add another album
        </Button>
      </div>
      <div className="save-bar fixed inset-x-0 bottom-0 z-20 flex items-center justify-end gap-4 border-t border-line bg-canvas px-4 pb-[max(0.75rem,var(--safe-bottom))] pt-3 text-sm text-ink-2 sm:px-6">
        {rows.length} {rows.length === 1 ? "album" : "albums"}
        <Button
          variant="primary"
          onClick={review}
          pending={reviewing.pending && "Checking"}
        >
          Review and create
        </Button>
      </div>

      {step === "paste" ? (
        <PasteDialog
          pending={loading.pending}
          error={loading.error}
          onPaste={load}
          onClose={() => setStep(null)}
        />
      ) : null}
      {step === "review" ? (
        <ConfirmDialog
          title={`Make ${rows.length} ${rows.length === 1 ? "album" : "albums"}?`}
          confirm="Make them"
          pending="Making them"
          danger={false}
          wait={5}
          onClose={() => setStep(null)}
          onConfirm={create}
        >
          <Review rows={rows} />
        </ConfirmDialog>
      ) : null}
    </div>
  );
}

const VisibilitySelect = ({
  value,
  onChange,
  children,
}: {
  value: Visibility | "";
  onChange: (value: Visibility) => void;
  children?: ReactNode;
}) => (
  <Select
    aria-label="Who can see it"
    value={value}
    onChange={(event) => onChange(event.target.value as Visibility)}
  >
    {children}
    {Object.entries(VISIBILITY_LABELS).map(([key, label]) => (
      <option key={key} value={key}>
        {label}
      </option>
    ))}
  </Select>
);

/** Changes every row you picked. */
function BulkBar({
  count,
  onChange,
  onFill,
  onDelete,
}: {
  count: number;
  onChange: (changes: (row: BulkRow) => Partial<BulkRow>) => void;
  onFill: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="mb-4 rounded-panel bg-surface p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <p className="mr-auto font-semibold text-ink">{count} selected</p>
        <Button
          size="sm"
          onClick={onFill}
          disabled={count < 2}
          title="Copies everything but the name from the first one"
        >
          <IconArrowDown size={16} stroke={2} />
          Fill down
        </Button>
        <Button size="sm" variant="danger" onClick={onDelete}>
          <IconTrash size={16} stroke={2} />
          Delete
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Input
          type="date"
          aria-label="Date for all of them"
          onChange={(event) => {
            const eventDate = event.target.value;
            onChange(() => ({ eventDate }));
          }}
        />
        <PlacePicker
          placeholder="Place for all of them"
          onPick={(place) => onChange(() => ({ place }))}
        />
        <PeoplePicker
          placeholder="Admin for all of them"
          onPick={(person) =>
            onChange(({ admins }) => ({
              admins: [
                ...admins.filter((admin) => admin.id !== person.id),
                person,
              ],
            }))
          }
        />
        <Input
          aria-label="Description for all of them"
          placeholder="Description for all of them"
          onChange={(event) => {
            const description = event.target.value;
            onChange(() => ({ description }));
          }}
        />
        <VisibilitySelect
          value=""
          onChange={(visibility) => onChange(() => ({ visibility }))}
        >
          <option value="" disabled>
            Who can see them
          </option>
        </VisibilitySelect>
        <Select
          aria-label="Share links"
          value=""
          onChange={(event) => {
            const allowPublicSharing = event.target.value === "yes";
            onChange(() => ({ allowPublicSharing }));
          }}
        >
          <option value="" disabled>
            Share links
          </option>
          <option value="yes">Allowed</option>
          <option value="no">Not allowed</option>
        </Select>
      </div>
    </div>
  );
}

function Row({
  row,
  canInvite,
  problem,
  isPicked,
  onPick,
  onChange,
  onDuplicate,
  onRemove,
}: {
  row: BulkRow;
  canInvite: boolean;
  problem?: string;
  isPicked: boolean;
  onPick: () => void;
  onChange: (changes: Partial<BulkRow>) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const { place, admins, pendingSlackIds } = row;
  const where = [place.name, place.city, place.country].filter(Boolean);
  return (
    <tr className="align-top [&>td]:px-2 [&>td]:py-3">
      <td>
        <Checkbox
          aria-label={`Select ${row.name || "this row"}`}
          className="ml-2 mt-4"
          checked={isPicked}
          onChange={onPick}
        />
      </td>
      <td>
        <Input
          aria-label="Name"
          aria-invalid={Boolean(problem)}
          placeholder="Album name"
          value={row.name}
          onChange={(event) => onChange({ name: event.target.value })}
        />
        <span className="mt-1.5 flex items-center pl-1 text-[13px] text-ink-3">
          /events/
          <input
            aria-label="Link"
            value={row.slug}
            onChange={(event) =>
              onChange({ slug: slugTyping(event.target.value) })
            }
            className="min-w-0 flex-1 bg-transparent text-ink-2"
          />
        </span>
        <Problem className="mt-1">{problem}</Problem>
      </td>
      <td>
        <Textarea
          aria-label="Description"
          rows={2}
          value={row.description}
          onChange={(event) => onChange({ description: event.target.value })}
          className="min-h-12"
        />
      </td>
      <td>
        <Input
          type="date"
          aria-label="Date"
          value={row.eventDate}
          onChange={(event) => onChange({ eventDate: event.target.value })}
        />
      </td>
      <td>
        <PlacePicker
          placeholder="Place"
          value={[...new Set(where)].join(", ")}
          onPick={(next) => onChange({ place: next })}
          onClear={() => onChange({ place: blankRow().place })}
        />
      </td>
      <td>
        <PeoplePicker
          exclude={admins.map((admin) => admin.id)}
          onPick={(person) => onChange({ admins: [...admins, person] })}
        />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {admins.map((admin) => (
            <Chip
              key={admin.id}
              label={admin.name}
              onRemove={() =>
                onChange({ admins: admins.filter((one) => one !== admin) })
              }
            >
              <Avatar user={admin} size="xs" />
            </Chip>
          ))}
          {pendingSlackIds.map((id) => (
            <Chip
              key={id}
              label={id}
              onRemove={() =>
                onChange({
                  pendingSlackIds: pendingSlackIds.filter((one) => one !== id),
                })
              }
            />
          ))}
        </div>
        {canInvite ? (
          <input
            aria-label="Slack IDs"
            placeholder="Or Slack IDs, then Enter"
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              const added = parseSlackIds(event.currentTarget.value);
              event.currentTarget.value = "";
              onChange({
                pendingSlackIds: [...new Set([...pendingSlackIds, ...added])],
              });
            }}
            className="mt-1.5 w-full bg-transparent px-1 font-mono text-xs text-ink placeholder:font-sans placeholder:text-ink-3"
          />
        ) : null}
      </td>
      <td>
        <VisibilitySelect
          value={row.visibility}
          onChange={(visibility) => onChange({ visibility })}
        />
        <label className="mt-2 flex items-center gap-2 pl-1 text-[13px] text-ink-2">
          <Checkbox
            checked={row.allowPublicSharing}
            onChange={(event) =>
              onChange({ allowPublicSharing: event.target.checked })
            }
          />
          Share links
        </label>
      </td>
      <td>
        <div className="mt-1 flex">
          <IconButton label="Duplicate" onClick={onDuplicate}>
            <IconCopy size={17} stroke={2} />
          </IconButton>
          <IconButton
            label="Remove"
            onClick={onRemove}
            className="hover:text-danger"
          >
            <IconTrash size={17} stroke={2} />
          </IconButton>
        </div>
      </td>
    </tr>
  );
}

const Chip = ({
  label,
  onRemove,
  children,
}: {
  label: string;
  onRemove: () => void;
  children?: ReactNode;
}) => (
  <span className="inline-flex items-center gap-1.5 rounded-full bg-raised py-1 pl-2 pr-1 text-xs text-ink">
    {children}
    {label}
    <button
      type="button"
      aria-label={`Remove ${label}`}
      onClick={onRemove}
      className="rounded-full p-0.5 text-ink-3 hover:text-danger"
    >
      <IconX size={13} stroke={2.5} />
    </button>
  </span>
);

function PasteDialog({
  pending,
  error,
  onPaste,
  onClose,
}: {
  pending: boolean;
  error: string | null;
  onPaste: (text: string) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  return (
    <Dialog
      title="Paste from a spreadsheet"
      size="md"
      onClose={onClose}
      locked={pending}
      footer={
        <Button
          variant="primary"
          disabled={!text.trim()}
          pending={pending && "Looking up places"}
          onClick={() => onPaste(text)}
        >
          Add them
        </Button>
      }
    >
      <p className="mb-4">
        Copy the cells from Excel or Google Sheets, with these names on top:{" "}
        {Object.values(COLUMNS).map((name) => (
          <code
            key={name}
            className="mr-1.5 inline-block rounded-md bg-raised px-1.5 text-[13px] text-ink"
          >
            {name}
          </code>
        ))}
      </p>
      <Field label="Cells">
        <Textarea
          data-autofocus
          rows={10}
          value={text}
          onChange={(event) => setText(event.target.value)}
          className="font-mono text-xs sm:text-xs"
        />
      </Field>
      <Problem>{error}</Problem>
    </Dialog>
  );
}

const Review = ({ rows }: { rows: BulkRow[] }) => (
  <ul className="divide-y divide-line">
    {rows.map((row) => {
      const people = [
        ...row.admins.map((admin) => admin.name),
        ...row.pendingSlackIds,
      ];
      return (
        <li key={row.id} className="py-2.5 text-sm">
          <p className="flex items-baseline justify-between gap-3">
            <span className="truncate font-semibold text-ink">{row.name}</span>
            <span className="shrink-0 font-mono text-xs">/{row.slug}</span>
          </p>
          <p>
            {[
              row.eventDate || "No date",
              row.place.name || "No place",
              VISIBILITY_LABELS[row.visibility],
            ].join(" · ")}
          </p>
          {people.length > 0 ? <p>Admins: {people.join(", ")}</p> : null}
        </li>
      );
    })}
  </ul>
);
