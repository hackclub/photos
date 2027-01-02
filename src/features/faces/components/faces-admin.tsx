"use client";

import { IconX } from "@tabler/icons-react";
import { useEffect, useEffectEvent, useState } from "react";
import { Button, IconButton } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Field, Input, Problem, Select, Switch } from "@/components/ui/field";
import { EmptyState, Section } from "@/components/ui/page";
import { Spinner } from "@/components/ui/spinner";
import { Meter, Table } from "@/components/ui/table";
import {
  cancelFaceJob,
  controlFaceQueue,
  deleteAllFaceIndexing,
  scanMissingFaces,
  setEventFaceIndexing,
  syncFaces,
  updateFaceSettings,
} from "@/features/faces/actions";
import { type Result, useAction } from "@/hooks/use-action";
import { useQuery } from "@/hooks/use-query";
import type { QueryOutput } from "@/lib/query";

type State = QueryOutput<"faceAdmin">;
type Run = (work: () => Promise<Result>) => Promise<boolean>;

const REFRESH_MS = 20_000;
const CANCELLABLE = ["active", "waiting", "delayed", "paused"];

const indexedIn = ({ scans }: State["events"][number]) =>
  (scans.ready ?? 0) + (scans.skipped ?? 0);

/** Fetches what the worker has done, then shows it. Now and then by itself. */
export function FacesAdmin() {
  const { data, error, refresh } = useQuery("faceAdmin", undefined);
  const sync = useEffectEvent(async () => {
    if (document.visibilityState !== "visible") return;
    await syncFaces().catch(() => null);
    refresh();
  });
  useEffect(() => {
    void sync();
    const timer = setInterval(() => void sync(), REFRESH_MS);
    return () => clearInterval(timer);
  }, []);
  const [run, { pending, error: problem }] = useAction(
    (work: () => Promise<Result>) => work(),
    { onSuccess: () => void sync() },
  );

  if (!data) {
    return error ? (
      <EmptyState
        title="Couldn't load this"
        description={error}
        action={<Button onClick={refresh}>Try again</Button>}
      />
    ) : (
      <div className="flex h-64 items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }
  return (
    <div className="space-y-8">
      <Problem>{problem ?? error}</Problem>
      <Queue state={data} run={run} pending={pending} />
      <Albums state={data} run={run} pending={pending} />
      <Defaults settings={data.settings} run={run} pending={pending} />
      <DeleteAll run={run} />
    </div>
  );
}

type Props = { state: State; run: Run; pending: boolean };

function Queue({ state: { queue, events }, run, pending }: Props) {
  const sum = (of: (event: State["events"][number]) => number) =>
    events.reduce((total, event) => total + of(event), 0);
  const counts = queue?.counts ?? {};
  const waiting =
    (counts.waiting ?? 0) + (counts.delayed ?? 0) + (counts.paused ?? 0);
  const facts = {
    "Indexed photos": `${sum(indexedIn)} / ${sum((event) => event.imageCount)}`,
    Skipped: sum((event) => event.scans.skipped ?? 0),
    Queued: waiting,
    Active: counts.active ?? 0,
    Queue: queue ? (queue.paused ? "Paused" : "Running") : "Can't be reached",
  };
  return (
    <Section
      title="Queue"
      description="Pause stops the next job. Stop cancels everything that's queued, and throws away what's running."
      actions={
        <>
          <Button
            variant="primary"
            disabled={pending}
            onClick={() => run(() => scanMissingFaces())}
          >
            Scan what's missing
          </Button>
          <Button
            disabled={pending || !queue}
            onClick={() =>
              run(() => controlFaceQueue(queue?.paused ? "resume" : "pause"))
            }
          >
            {queue?.paused ? "Resume" : "Pause"}
          </Button>
          <Button
            variant="danger"
            disabled={pending || !queue}
            onClick={() => run(() => controlFaceQueue("stop"))}
          >
            Stop all
          </Button>
        </>
      }
    >
      <dl className="mb-3 flex flex-wrap gap-x-10 gap-y-4 rounded-panel bg-surface px-5 py-4">
        {Object.entries(facts).map(([label, value]) => (
          <div key={label}>
            <dt className="text-[13px] text-ink-2">{label}</dt>
            <dd className="text-sm font-medium tabular-nums text-ink">
              {value.toLocaleString("en-US")}
            </dd>
          </div>
        ))}
      </dl>
      <ul className="divide-y divide-line rounded-panel bg-surface text-sm">
        {queue?.jobs.map((job) => (
          <li
            key={job.id}
            className="flex min-h-13 items-center justify-between gap-4 px-4 py-2"
          >
            <div className="min-w-0">
              <p className="truncate text-ink">
                {job.type} <span className="text-ink-3">#{job.id}</span>
              </p>
              <p className="truncate text-[13px] text-ink-2">
                {[
                  job.state,
                  new Date(job.createdAt).toLocaleString("en-US"),
                  job.failedReason,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            {job.id && CANCELLABLE.includes(job.state) ? (
              <IconButton
                label="Cancel job"
                disabled={pending}
                onClick={() => run(() => cancelFaceJob(String(job.id)))}
                className="size-8"
              >
                <IconX size={16} stroke={2} />
              </IconButton>
            ) : null}
          </li>
        ))}
        {queue?.jobs.length ? null : (
          <li className="px-4 py-6 text-center text-ink-3">No recent jobs.</li>
        )}
      </ul>
    </Section>
  );
}

function Albums({ state, run, pending }: Props) {
  return (
    <Section
      title="Albums"
      description="Turn one on, or scan only the photos it's missing."
    >
      <div className="max-h-[32rem] overflow-y-auto rounded-panel">
        <Table
          rows={state.events}
          sticky={false}
          empty={{ title: "No albums yet" }}
          columns={[
            {
              label: "Album",
              cell: (event) => (
                <>
                  <p className="truncate">{event.name}</p>
                  <p className="truncate text-[13px] text-ink-2">
                    {indexedIn(event)} of {event.imageCount} · {event.status}
                    {event.scans.skipped
                      ? ` · ${event.scans.skipped} skipped`
                      : null}
                  </p>
                </>
              ),
            },
            {
              label: "Progress",
              className: "hidden sm:table-cell",
              cell: (event) => (
                <Meter
                  value={indexedIn(event) / (event.imageCount || 1)}
                  className="w-40"
                />
              ),
            },
            {
              label: "",
              cell: (event) => (
                <span className="flex justify-end gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() =>
                      run(() => setEventFaceIndexing(event.id, !event.enabled))
                    }
                  >
                    {event.enabled ? "Turn off" : "Turn on"}
                  </Button>
                  <Button
                    size="sm"
                    disabled={pending}
                    onClick={() => run(() => scanMissingFaces(event.id))}
                  >
                    Scan
                  </Button>
                </span>
              ),
            },
          ]}
        />
      </div>
    </Section>
  );
}

const FRACTION = { min: 0, max: 1, step: 0.01 };

function Defaults({
  settings,
  run,
  pending,
}: {
  settings: State["settings"];
  run: Run;
  pending: boolean;
}) {
  const [values, setValues] = useState(settings);
  const set = (changes: Partial<typeof values>) =>
    setValues({ ...values, ...changes });
  const number = (
    key: "maxFaces" | "suggestionThreshold" | "blurThreshold",
    label: string,
    limits: { min: number; max: number; step: number },
  ) => (
    <Field label={label}>
      <Input
        type="number"
        required
        {...limits}
        value={values[key]}
        onChange={(event) => set({ [key]: event.target.valueAsNumber })}
      />
    </Field>
  );
  return (
    <Section title="Defaults" description="For albums that get turned on.">
      <form
        action={() => void run(() => updateFaceSettings(values))}
        className="space-y-4 rounded-panel bg-surface p-4"
      >
        <Switch
          label="Scan new uploads"
          hint="In albums that are turned on."
          checked={values.scanNewUploads}
          onChange={(scanNewUploads) => set({ scanNewUploads })}
        />
        <Switch
          label="Automatic suggestions"
          hint="Asks people who turned it on whether a photo is of them."
          checked={values.autoSuggestions}
          onChange={(autoSuggestions) => set({ autoSuggestions })}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Algorithm">
            <Select
              value={values.algorithm}
              onChange={(event) =>
                set({
                  algorithm: event.target.value as typeof values.algorithm,
                })
              }
            >
              <option value="fast">Fast</option>
              <option value="accurate">Accurate</option>
              <option value="very-accurate">Very accurate</option>
            </Select>
          </Field>
          {number("maxFaces", "Most faces in a photo", {
            min: 1,
            max: 500,
            step: 1,
          })}
          {number("suggestionThreshold", "How sure to suggest", FRACTION)}
          {number("blurThreshold", "How sure to blur", FRACTION)}
        </div>
        <Button type="submit" disabled={pending}>
          Save
        </Button>
      </form>
    </Section>
  );
}

function DeleteAll({ run }: { run: Run }) {
  const [asking, setAsking] = useState(false);
  return (
    <Section
      title="Delete all face data"
      description="Every album index, detected face, suggestion and gallery."
      actions={
        <Button variant="danger" onClick={() => setAsking(true)}>
          Delete all
        </Button>
      }
    >
      {asking ? (
        <ConfirmDialog
          title="Delete all face data?"
          confirm="Delete all of it"
          pending="Deleting…"
          onClose={() => setAsking(false)}
          onConfirm={async () => {
            await run(deleteAllFaceIndexing);
          }}
        >
          Every album has to be scanned again after this. People keep their own
          scans.
        </ConfirmDialog>
      ) : null}
    </Section>
  );
}
