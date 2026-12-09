"use client";

import { useEffect, useEffectEvent, useState, useTransition } from "react";
import { IconX } from "@tabler/icons-react";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { SelectField, Switch, inputClass } from "@/components/admin/form";
import { Button } from "@/components/ui/kit";
import {
  cancelFaceJob,
  controlFaceQueue,
  deleteAllFaceIndexing,
  getFaceAdminState,
  processPendingFaceIndexing,
  setEventFaceIndexing,
  synchronizeFaceJobs,
  updateFaceSystemSettings,
} from "@/app/actions/faces-admin";

type State = Awaited<ReturnType<typeof getFaceAdminState>>;

export default function FaceAdminClient() {
  const [state, setState] = useState<State | null>(null);
  const [settings, setSettings] = useState<State["settings"] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  async function refresh(sync = false) {
    try {
      if (sync) await synchronizeFaceJobs();
      const next = await getFaceAdminState();
      setState(next);
      setSettings((current) => current ?? next.settings);
      setError(null);
    } catch (refreshError) {
      setError(
        refreshError instanceof Error
          ? refreshError.message
          : "Failed to load queue",
      );
    }
  }
  const refreshOnInterval = useEffectEvent(refresh);

  // biome-ignore lint/correctness/useExhaustiveDependencies: Effect Events stay out of dependency arrays.
  useEffect(() => {
    void refreshOnInterval(true);
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void refreshOnInterval(true);
    }, 20000);
    return () => window.clearInterval(interval);
  }, []);

  function run(action: () => Promise<unknown>) {
    startTransition(async () => {
      try {
        await action();
        await refresh(true);
      } catch (actionError) {
        setError(
          actionError instanceof Error ? actionError.message : "Action failed",
        );
      }
    });
  }

  if (!state || !settings) {
    return (
      <div className="flex min-h-64 flex-col items-center justify-center gap-3 text-ink-2">
        {error ? (
          <>
            <p className="text-sm text-red-400">{error}</p>
            <Button onClick={() => void refresh(true)}>Try again</Button>
          </>
        ) : (
          <LoadingSpinner label="Loading face queue" />
        )}
      </div>
    );
  }

  const ready = state.events.reduce(
    (sum, event) => sum + (event.scans.ready ?? 0) + (event.scans.skipped ?? 0),
    0,
  );
  const skipped = state.events.reduce(
    (sum, event) => sum + (event.scans.skipped ?? 0),
    0,
  );
  const total = state.events.reduce((sum, event) => sum + event.imageCount, 0);
  const queued =
    (state.queue.counts.waiting ?? 0) +
    (state.queue.counts.delayed ?? 0) +
    (state.queue.counts.paused ?? 0);

  return (
    <div className="space-y-6">
      {isPending ? <LoadingSpinner size="sm" label="Updating face queue…" /> : null}
      {error ? (
        <p className="rounded-ctl border border-red-500/25 px-3 py-2.5 text-sm text-red-400">
          {error}
        </p>
      ) : null}

      <dl className="flex flex-wrap gap-x-10 gap-y-4 rounded-panel border border-line px-5 py-4">
        <Stat label="Indexed photos" value={`${ready}/${total}`} />
        {skipped > 0 ? (
          <Stat label="Skipped" value={skipped.toLocaleString()} />
        ) : null}
        <Stat label="Queued" value={queued.toLocaleString()} />
        <Stat
          label="Active"
          value={(state.queue.counts.active ?? 0).toString()}
        />
        <Stat
          label="Queue"
          value={state.queue.paused ? "Paused" : "Running"}
        />
      </dl>

      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-sm font-medium text-ink">Queue</h2>
            <p className="mt-0.5 text-xs text-ink-3">
              Pause stops the next job. Stop cancels queued work and discards
              active results.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              disabled={isPending}
              onClick={() => run(() => processPendingFaceIndexing())}
            >
              Process pending
            </Button>
            <Button
              disabled={isPending || state.queue.paused}
              onClick={() => run(() => controlFaceQueue("pause"))}
            >
              Pause
            </Button>
            <Button
              disabled={isPending || !state.queue.paused}
              onClick={() => run(() => controlFaceQueue("resume"))}
            >
              Resume
            </Button>
            <Button
              variant="danger"
              disabled={isPending}
              onClick={() => run(() => controlFaceQueue("stop"))}
            >
              Stop all
            </Button>
          </div>
        </div>
        <div className="divide-y divide-line rounded-panel border border-line">
          {state.queue.jobs.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-ink-3">
              No recent jobs.
            </p>
          ) : (
            state.queue.jobs.map((job) => (
              <div
                key={job.id}
                className="flex items-center justify-between gap-4 px-4 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm text-ink">
                    {job.type} <span className="text-ink-3">#{job.id}</span>
                  </p>
                  <p className="truncate text-xs text-ink-3">
                    {job.state} · {new Date(job.createdAt).toLocaleString()}
                    {job.failedReason ? ` · ${job.failedReason}` : ""}
                  </p>
                </div>
                {["active", "waiting", "delayed", "paused"].includes(
                  job.state,
                ) && job.id ? (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => run(() => cancelFaceJob(job.id!))}
                    className="inline-flex size-8 items-center justify-center rounded-full text-ink-3 transition-colors hover:bg-raised hover:text-red-400"
                    aria-label="Cancel job"
                  >
                    <IconX size={16} stroke={1.75} />
                  </button>
                ) : null}
              </div>
            ))
          )}
        </div>
      </section>

      <section>
        <div className="mb-3">
          <h2 className="text-sm font-medium text-ink">Albums</h2>
          <p className="mt-0.5 text-xs text-ink-3">
            Enable an album or process only its missing photos.
          </p>
        </div>
        <div className="rounded-panel border border-line text-sm">
          <div className="sticky top-11 z-10 flex items-center gap-3 rounded-t-panel border-b border-line bg-canvas px-4 py-2 text-xs text-ink-3">
            <span className="flex-1">Album</span>
            <span className="hidden w-40 sm:block">Progress</span>
            <span className="w-36" />
          </div>
          <div className="max-h-[520px] divide-y divide-line overflow-y-auto">
            {state.events.map((event) => {
              const indexed =
                (event.scans.ready ?? 0) + (event.scans.skipped ?? 0);
              const skippedCount = event.scans.skipped ?? 0;
              return (
                <div
                  key={event.id}
                  className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-surface"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-ink">{event.name}</p>
                    <p className="truncate text-xs text-ink-3">
                      {indexed}/{event.imageCount} indexed · {event.status}
                      {skippedCount > 0 ? ` · ${skippedCount} skipped` : ""}
                    </p>
                  </div>
                  <div className="hidden h-1 w-40 overflow-hidden rounded-full bg-raised sm:block">
                    <div
                      className="h-full bg-ink-2 transition-all"
                      style={{
                        width: `${event.imageCount ? (indexed / event.imageCount) * 100 : 0}%`,
                      }}
                    />
                  </div>
                  <div className="flex w-36 justify-end gap-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={isPending}
                      onClick={() =>
                        run(() =>
                          setEventFaceIndexing(event.id, !event.enabled),
                        )
                      }
                    >
                      {event.enabled ? "Disable" : "Enable"}
                    </Button>
                    <Button
                      size="sm"
                      disabled={isPending}
                      onClick={() =>
                        run(() => processPendingFaceIndexing(event.id))
                      }
                    >
                      Process
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section>
        <div className="mb-3">
          <h2 className="text-sm font-medium text-ink">Defaults</h2>
          <p className="mt-0.5 text-xs text-ink-3">
            Applied when a new album index is created.
          </p>
        </div>
        <div className="space-y-4 rounded-panel border border-line p-4">
          <Switch
            label="Scan new uploads"
            description="Queue image uploads when face indexing is enabled."
            checked={settings.scanNewUploads}
            onChange={(scanNewUploads) =>
              setSettings({ ...settings, scanNewUploads })
            }
          />
          <Switch
            label="Automatic suggestions"
            description="Suggest matches for opted-in album participants."
            checked={settings.autoSuggestions}
            onChange={(autoSuggestions) =>
              setSettings({ ...settings, autoSuggestions })
            }
          />
          <div className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
            <label className="block text-[13px] font-medium text-ink-2">
              <span className="mb-1.5 block">Algorithm</span>
              <SelectField
                value={settings.algorithm}
                onChange={(event) =>
                  setSettings({
                    ...settings,
                    algorithm: event.target.value as typeof settings.algorithm,
                  })
                }
              >
                <option value="fast">Fast</option>
                <option value="accurate">Accurate</option>
                <option value="very-accurate">Very accurate</option>
              </SelectField>
            </label>
            <NumberField
              label="Maximum faces per photo"
              value={settings.maxFaces}
              min={1}
              max={500}
              step={1}
              onChange={(maxFaces) => setSettings({ ...settings, maxFaces })}
            />
            <NumberField
              label="Suggestion confidence"
              value={settings.suggestionThreshold}
              min={0}
              max={1}
              step={0.01}
              onChange={(suggestionThreshold) =>
                setSettings({ ...settings, suggestionThreshold })
              }
            />
            <NumberField
              label="Blur confidence"
              value={settings.blurThreshold}
              min={0}
              max={1}
              step={0.01}
              onChange={(blurThreshold) =>
                setSettings({ ...settings, blurThreshold })
              }
            />
          </div>
          <div>
            <Button
              disabled={isPending}
              onClick={() => run(() => updateFaceSystemSettings(settings))}
            >
              Save settings
            </Button>
          </div>
        </div>
      </section>

      <section className="rounded-panel border border-red-500/25 p-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-medium text-red-400">
              Delete all face data
            </h2>
            <p className="mt-0.5 text-xs text-ink-3">
              Removes every album index, detection, suggestion and gallery.
            </p>
          </div>
          <Button
            variant="danger"
            disabled={isPending}
            onClick={() => {
              if (
                window.confirm(
                  "Delete ALL processed face data (album indexes, detections, suggestions, and galleries)? This cannot be undone.",
                )
              ) {
                run(() => deleteAllFaceIndexing());
              }
            }}
          >
            Delete all
          </Button>
        </div>
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-ink-3">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium tabular-nums text-ink">
        {value}
      </dd>
    </div>
  );
}

function NumberField({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block text-[13px] font-medium text-ink-2">
      <span className="mb-1.5 block">{label}</span>
      <input
        type="number"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(event) => onChange(Number(event.target.value))}
        className={inputClass}
      />
    </label>
  );
}
