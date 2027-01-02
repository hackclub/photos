"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/loading-spinner";
import { notify } from "@/components/ui/notify";
import { logger } from "@/lib/client-logger";
import { formatBytes } from "@/lib/format";

interface StorageStats {
  totalSize: number;
  totalFiles: number;
  breakdown: {
    events: { size: number; count: number };
    thumbnails: { size: number; count: number };
    exports: { size: number; count: number };
    banners: { size: number; count: number };
    other: { size: number; count: number };
  };
  eventBreakdown: {
    id: string;
    name: string;
    size: number;
    count: number;
  }[];
  userBreakdown: {
    id: string;
    name: string;
    size: number;
    count: number;
    storageLimit: number;
    isGlobalAdmin: boolean;
  }[];
}

const SHADES = ["bg-ink", "bg-ink/70", "bg-ink/50", "bg-ink/35", "bg-ink/20"];

export default function StorageClient() {
  const [stats, setStats] = useState<StorageStats | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);
  useEffect(() => {
    void import("@/features/admin/storage-actions").then(
      ({ getStorageStats }) =>
        getStorageStats().then((result) => {
          if (result.success && result.stats)
            setStats(result.stats as StorageStats);
          else setStatsError(result.error || "Failed to load storage stats");
        }),
    );
  }, []);

  const maintenance = (
    <section>
      <div className="mb-3">
        <h2 className="lettering text-xl leading-tight text-ink">
          Maintenance
        </h2>
        <p className="mt-0.5 text-[13px] text-ink-2">
          These scan storage and can take a few minutes.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <CleanupButton />
        <RepairExifButton />
      </div>
    </section>
  );

  if (!stats) {
    return (
      <div className="space-y-6">
        {maintenance}
        <p className="rounded-panel bg-surface py-12 text-center text-sm text-ink-3">
          {statsError || <LoadingSpinner label="Loading storage stats…" />}
        </p>
      </div>
    );
  }

  const types = [
    { name: "Albums", ...stats.breakdown.events },
    { name: "Thumbnails", ...stats.breakdown.thumbnails },
    { name: "Exports", ...stats.breakdown.exports },
    { name: "Banners", ...stats.breakdown.banners },
    { name: "Other", ...stats.breakdown.other },
  ];
  const topEvents = [...stats.eventBreakdown]
    .sort((a, b) => b.size - a.size)
    .slice(0, 10);
  const topUsers = [...stats.userBreakdown]
    .sort((a, b) => b.size - a.size)
    .slice(0, 10);
  const pct = (value: number, total: number) =>
    total > 0 ? (value / total) * 100 : 0;

  return (
    <div className="space-y-6">
      <section>
        <div className="mb-3 flex items-baseline justify-between gap-4">
          <h2 className="lettering text-xl leading-tight text-ink">Usage</h2>
          <p className="text-sm tabular-nums text-ink-2">
            <span className="font-medium text-ink">
              {formatBytes(stats.totalSize)}
            </span>{" "}
            · {stats.totalFiles.toLocaleString()} files
          </p>
        </div>
        <div className="mb-3 flex h-2 w-full overflow-hidden rounded-full bg-raised">
          {types.map((item, index) => (
            <div
              key={item.name}
              className={SHADES[index % SHADES.length]}
              style={{ width: `${pct(item.size, stats.totalSize)}%` }}
              title={`${item.name}: ${formatBytes(item.size)}`}
            />
          ))}
        </div>
        <div className="rounded-panel bg-surface text-sm">
          <div className="flex items-center gap-3 rounded-t-panel border-b border-line bg-canvas px-4 py-2 text-[13px] text-ink-2">
            <span className="flex-1">Type</span>
            <span className="w-24 text-right">Files</span>
            <span className="w-24 text-right">Size</span>
            <span className="hidden w-16 text-right sm:block">Share</span>
          </div>
          <div className="divide-y divide-line">
            {types.map((item, index) => (
              <div
                key={item.name}
                className="flex items-center gap-3 px-4 py-2.5"
              >
                <span className="flex flex-1 items-center gap-2 text-ink">
                  <span
                    className={`size-2 rounded-full ${SHADES[index % SHADES.length]}`}
                  />
                  {item.name}
                </span>
                <span className="w-24 text-right tabular-nums text-ink-2">
                  {item.count.toLocaleString()}
                </span>
                <span className="w-24 text-right tabular-nums text-ink-2">
                  {formatBytes(item.size)}
                </span>
                <span className="hidden w-16 text-right tabular-nums text-ink-3 sm:block">
                  {pct(item.size, stats.totalSize).toFixed(1)}%
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section>
        <div className="mb-3">
          <h2 className="lettering text-xl leading-tight text-ink">
            Largest albums
          </h2>
          <p className="mt-0.5 text-[13px] text-ink-2">
            {formatBytes(stats.breakdown.events.size)} across all albums.
          </p>
        </div>
        <div className="rounded-panel bg-surface text-sm">
          <div className="flex items-center gap-3 rounded-t-panel border-b border-line bg-canvas px-4 py-2 text-[13px] text-ink-2">
            <span className="flex-1">Album</span>
            <span className="hidden w-32 sm:block" />
            <span className="w-20 text-right">Files</span>
            <span className="w-24 text-right">Size</span>
          </div>
          <div className="divide-y divide-line">
            {topEvents.length === 0 ? (
              <p className="px-4 py-6 text-center text-ink-3">No albums yet.</p>
            ) : (
              topEvents.map((event) => (
                <div
                  key={event.id}
                  className="flex items-center gap-3 px-4 py-2.5"
                >
                  <span className="min-w-0 flex-1 truncate text-ink">
                    {event.name}
                  </span>
                  <div className="hidden h-1 w-32 overflow-hidden rounded-full bg-raised sm:block">
                    <div
                      className="h-full bg-ink-2"
                      style={{
                        width: `${pct(event.size, topEvents[0]?.size || 0)}%`,
                      }}
                    />
                  </div>
                  <span className="w-20 text-right tabular-nums text-ink-2">
                    {event.count.toLocaleString()}
                  </span>
                  <span className="w-24 text-right tabular-nums text-ink-2">
                    {formatBytes(event.size)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      <section>
        <div className="mb-3">
          <h2 className="lettering text-xl leading-tight text-ink">
            Largest users
          </h2>
        </div>
        <div className="rounded-panel bg-surface text-sm">
          <div className="flex items-center gap-3 rounded-t-panel border-b border-line bg-canvas px-4 py-2 text-[13px] text-ink-2">
            <span className="flex-1">User</span>
            <span className="w-40 text-right">Usage / limit</span>
            <span className="hidden w-20 text-right sm:block">Files</span>
            <span className="hidden w-24 text-right md:block">Avg. file</span>
          </div>
          <div className="divide-y divide-line">
            {topUsers.map((user) => {
              const isUnlimited =
                user.storageLimit === -1 || user.isGlobalAdmin;
              const used = isUnlimited
                ? 0
                : Math.min(100, pct(user.size, user.storageLimit));
              return (
                <div
                  key={user.id}
                  className="flex items-center gap-3 px-4 py-2.5"
                >
                  <span className="min-w-0 flex-1 truncate text-ink">
                    {user.name}
                  </span>
                  <div className="w-40 text-right">
                    <p className="tabular-nums text-ink-2">
                      {formatBytes(user.size)}{" "}
                      <span className="text-ink-3">
                        /{" "}
                        {isUnlimited
                          ? "Unlimited"
                          : formatBytes(user.storageLimit)}
                      </span>
                    </p>
                    {isUnlimited ? null : (
                      <div className="ml-auto mt-1 h-1 w-full overflow-hidden rounded-full bg-raised">
                        <div
                          className={`h-full ${used > 90 ? "bg-accent" : "bg-ink-2"}`}
                          style={{ width: `${used}%` }}
                        />
                      </div>
                    )}
                  </div>
                  <span className="hidden w-20 text-right tabular-nums text-ink-2 sm:block">
                    {user.count.toLocaleString()}
                  </span>
                  <span className="hidden w-24 text-right tabular-nums text-ink-3 md:block">
                    {formatBytes(user.count > 0 ? user.size / user.count : 0)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {maintenance}
    </div>
  );
}
function CleanupButton() {
  const [isCleaning, setIsCleaning] = useState(false);
  const [progress, setProgress] = useState<{
    checked: number;
    deleted: number;
  } | null>(null);

  const handleCleanup = async () => {
    if (
      !confirm(
        "Are you sure you want to scan for and delete ghost files? This may take a few minutes.",
      )
    ) {
      return;
    }
    setIsCleaning(true);
    setProgress({ checked: 0, deleted: 0 });

    try {
      const { cleanupGhostFiles } = await import(
        "@/features/admin/storage-actions"
      );
      let cursor: string | undefined;
      let totalChecked = 0;
      let totalDeleted = 0;
      let completed = false;

      while (!completed) {
        const result = await cleanupGhostFiles(cursor);
        if (!result.success) {
          throw new Error(result.error);
        }

        totalChecked += result.checked;
        totalDeleted += result.deleted;
        setProgress({ checked: totalChecked, deleted: totalDeleted });

        if (result.completed) {
          completed = true;
        } else {
          cursor = result.nextCursor;
        }
      }

      notify(
        `Cleanup complete!\nChecked: ${totalChecked} files\nDeleted: ${totalDeleted} ghost files`,
      );
      window.location.reload();
    } catch (error) {
      logger.error("Cleanup error:", error);
      notify(
        `Cleanup failed: ${error instanceof Error ? error.message : "Unknown error"}`,
      );
    } finally {
      setIsCleaning(false);
      setProgress(null);
    }
  };

  return (
    <Button onClick={handleCleanup} disabled={isCleaning}>
      {isCleaning ? (
        <>
          <LoadingSpinner size="sm" />
          {progress
            ? `Cleaning (${progress.checked} checked)...`
            : "Cleaning..."}
        </>
      ) : (
        "Cleanup Ghost Files"
      )}
    </Button>
  );
}

function RepairExifButton() {
  const [isRepairing, setIsRepairing] = useState(false);
  const [progress, setProgress] = useState<{
    checked: number;
    scanned: number;
    skipped: number;
    repaired: number;
    failed: number;
  } | null>(null);

  const handleRepair = async () => {
    if (
      !confirm(
        "Scan storage and rewrite media metadata for all images and videos? This runs in small batches and updates progress as it goes.",
      )
    )
      return;
    setIsRepairing(true);
    setProgress({ checked: 0, scanned: 0, skipped: 0, repaired: 0, failed: 0 });
    try {
      const { repairExifData } = await import(
        "@/features/admin/storage-actions"
      );
      let cursor: string | undefined;
      let totalChecked = 0;
      let totalScanned = 0;
      let totalSkipped = 0;
      let totalRepaired = 0;
      let totalFailed = 0;
      let completed = false;
      while (!completed) {
        const result = await repairExifData(cursor);
        if (!result.success) throw new Error(result.error);
        totalChecked += result.checked ?? 0;
        totalScanned += result.scanned ?? 0;
        totalSkipped += result.skipped ?? 0;
        totalRepaired += result.repaired ?? 0;
        totalFailed += result.failed ?? 0;
        setProgress({
          checked: totalChecked,
          scanned: totalScanned,
          skipped: totalSkipped,
          repaired: totalRepaired,
          failed: totalFailed,
        });
        completed = result.completed ?? true;
        cursor = result.nextCursor;
      }
      notify(
        `Metadata repair complete!\nChecked: ${totalChecked}\nScanned: ${totalScanned}\nSkipped: ${totalSkipped}\nFixed: ${totalRepaired}\nFailed: ${totalFailed}`,
      );
      window.location.reload();
    } catch (error) {
      logger.error("EXIF repair error:", error);
      notify(
        `EXIF repair failed: ${error instanceof Error ? error.message : "Unknown error"}`,
      );
    } finally {
      setIsRepairing(false);
      setProgress(null);
    }
  };

  return (
    <Button onClick={handleRepair} disabled={isRepairing}>
      {isRepairing ? (
        <>
          <LoadingSpinner size="sm" />
          {progress
            ? `Repairing metadata (${progress.checked} checked, ${progress.repaired} fixed, ${progress.failed} failed)...`
            : "Repairing metadata..."}
        </>
      ) : (
        "Scan and repair metadata"
      )}
    </Button>
  );
}
