"use client";
import {
  IconAlertCircle,
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconPhoto,
  IconRefresh,
  IconVideo,
  IconX,
} from "@tabler/icons-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useUpload } from "@/components/providers/UploadProvider";
import { buttonClass } from "@/components/ui/button-class";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import type { UploadFile } from "@/lib/media/browser-utils";

// Decode previews one at a time so a 200-photo import never spikes memory.
let thumbQueue: Promise<unknown> = Promise.resolve();
function makeThumb(src: string): Promise<string | null> {
  const run = thumbQueue.then(async () => {
    // Not fetch(): the page's connect-src policy forbids blob: URLs, while an
    // <img> may load them (img-src), so decode through an image element.
    const image = new Image();
    image.decoding = "async";
    image.src = src;
    await image.decode();
    const bitmap = await createImageBitmap(image, {
      resizeWidth: 160,
      resizeQuality: "low",
    });
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 80;
      canvas.height = 80;
      const ctx = canvas.getContext("2d", { alpha: false });
      if (!ctx) return null;
      const scale = Math.max(80 / bitmap.width, 80 / bitmap.height);
      const w = bitmap.width * scale;
      const h = bitmap.height * scale;
      ctx.drawImage(bitmap, (80 - w) / 2, (80 - h) / 2, w, h);
      const out = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.7),
      );
      return out ? URL.createObjectURL(out) : null;
    } finally {
      bitmap.close();
    }
  });
  thumbQueue = run.catch(() => null);
  return run.catch(() => null);
}

function RowThumb({ file }: { file: UploadFile }) {
  const [thumb, setThumb] = useState<string | null>(null);
  useEffect(() => {
    setThumb(null);
    if (!file.preview) return;
    let cancelled = false;
    let created: string | null = null;
    void makeThumb(file.preview).then((url) => {
      if (cancelled) {
        if (url) URL.revokeObjectURL(url);
        return;
      }
      created = url;
      setThumb(url);
    });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [file.preview]);

  const Icon = file.kind === "video" ? IconVideo : IconPhoto;
  return (
    <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-ctl bg-raised text-ink-3">
      {thumb ? (
        <img
          src={thumb}
          alt=""
          className="size-full object-cover"
          draggable={false}
        />
      ) : (
        <Icon size={18} stroke={1.5} />
      )}
    </div>
  );
}

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024)
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

function IconAction({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="flex size-7 shrink-0 items-center justify-center rounded-full text-ink-2 transition-colors hover:bg-raised hover:text-ink"
    >
      {children}
    </button>
  );
}

function Row({ file }: { file: UploadFile }) {
  const { cancelFile, retryFile, removeFile, online } = useUpload();
  const running = file.status === "uploading" || file.status === "processing";
  const failed = file.status === "error" || file.status === "cancelled";

  let status: React.ReactNode;
  if (file.status === "success") {
    status = (
      <span className="flex items-center gap-1 text-ink-2">
        <IconCheck size={14} stroke={2} /> Uploaded
      </span>
    );
  } else if (file.status === "error") {
    status = <span className="text-red-400">{file.error || "Failed"}</span>;
  } else if (file.status === "cancelled") {
    status = <span>Cancelled</span>;
  } else if (file.status === "pending") {
    status = <span>{online ? "Waiting" : "Waiting for connection"}</span>;
  } else if (file.converting) {
    status = <span>Converting</span>;
  } else if (file.status === "processing") {
    status = <span>Finishing</span>;
  } else {
    status = <span className="tabular-nums">{file.progress}%</span>;
  }

  return (
    <li className="flex items-center gap-3 px-4 py-2">
      <RowThumb file={file} />
      {running || file.converting ? <LoadingSpinner size="sm" /> : null}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm text-ink">{file.file.name}</p>
        <p className="mt-0.5 flex min-w-0 items-center gap-1.5 truncate text-xs text-ink-3">
          <span className="shrink-0">{formatBytes(file.file.size)}</span>
          <span aria-hidden>·</span>
          <span className="min-w-0 truncate">{status}</span>
        </p>
        {running && (
          <div className="mt-1.5 h-0.5 w-full overflow-hidden rounded-full bg-raised">
            <div
              className="h-full bg-ink-2 transition-[width] duration-300"
              style={{ width: `${file.progress}%` }}
            />
          </div>
        )}
      </div>
      {failed && (
        <IconAction label="Retry" onClick={() => retryFile(file.id)}>
          <IconRefresh size={16} stroke={1.75} />
        </IconAction>
      )}
      {(running || file.status === "pending") && (
        <IconAction label="Cancel" onClick={() => cancelFile(file.id)}>
          <IconX size={16} stroke={1.75} />
        </IconAction>
      )}
      {(failed || file.status === "success") && (
        <IconAction label="Dismiss" onClick={() => removeFile(file.id)}>
          <IconX size={16} stroke={1.75} />
        </IconAction>
      )}
    </li>
  );
}

export default function GlobalUploader() {
  const {
    files,
    isMinimized,
    setIsMinimized,
    cancelUpload,
    clearCompleted,
    retryAll,
    removeFile,
    error,
    setError,
    uploadSpeed,
    timeRemaining,
    online,
  } = useUpload();
  const [showDuplicates, setShowDuplicates] = useState(false);

  const stats = useMemo(() => {
    const duplicates = files.filter((f) => f.status === "duplicate");
    const rows = files.filter((f) => f.status !== "duplicate");
    const uploadable = rows.filter((f) => f.status !== "cancelled");
    const active = rows.filter(
      (f) =>
        f.status === "pending" ||
        f.status === "uploading" ||
        f.status === "processing",
    );
    const success = rows.filter((f) => f.status === "success");
    const failed = rows.filter((f) => f.status === "error");
    const progress =
      uploadable.length > 0
        ? Math.round(
            uploadable.reduce((acc, f) => acc + f.progress, 0) /
              uploadable.length,
          )
        : 0;
    const slugs = new Set(success.map((f) => f.eventSlug).filter(Boolean));
    const slug = slugs.size === 1 ? [...slugs][0] : undefined;
    return {
      duplicates,
      rows,
      uploadable: uploadable.length,
      active: active.length,
      success: success.length,
      failed: failed.length,
      progress,
      slug,
    };
  }, [files]);

  if (files.length === 0 && !error) return null;

  const { duplicates, rows, active, success, failed, uploadable, slug } = stats;
  const done = active === 0;

  let title: string;
  if (!done) {
    title = online
      ? `Uploading ${success} of ${uploadable}`
      : "Waiting for connection";
  } else if (failed > 0) {
    title = `${failed} failed`;
  } else if (success === 0 && duplicates.length > 0) {
    title = "Nothing new to upload";
  } else {
    title = "Upload complete";
  }

  const subtitle = !done
    ? online
      ? [
          uploadSpeed > 0 && `${(uploadSpeed / (1024 * 1024)).toFixed(1)} MB/s`,
          uploadSpeed > 0 &&
            timeRemaining !== null &&
            (timeRemaining < 60
              ? `${timeRemaining}s left`
              : `${Math.floor(timeRemaining / 60)}m left`),
          duplicates.length > 0 && `${duplicates.length} already in this album`,
        ]
          .filter(Boolean)
          .join(" · ") || "Starting…"
      : "Uploads resume automatically"
    : `${success} uploaded${duplicates.length > 0 ? ` · ${duplicates.length} already in this album` : ""}`;

  return (
    <div className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-50 w-auto space-y-2 sm:left-auto sm:right-4 sm:w-full sm:max-w-sm">
      {error && (
        <div className="flex items-start gap-3 rounded-2xl border border-line-strong bg-surface p-3.5">
          <IconAlertCircle
            size={18}
            stroke={1.75}
            className="mt-0.5 shrink-0 text-red-400"
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-ink">Upload failed</p>
            <p className="mt-0.5 text-sm text-red-400">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss"
            className="flex size-7 shrink-0 items-center justify-center rounded-full text-ink-2 transition-colors hover:bg-raised hover:text-ink"
          >
            <IconX size={16} stroke={1.75} />
          </button>
        </div>
      )}

      {files.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-line-strong bg-surface">
          <div className="flex items-center gap-1 pr-2">
            <button
              type="button"
              onClick={() => setIsMinimized(!isMinimized)}
              aria-expanded={!isMinimized}
              className="flex min-w-0 flex-1 items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-raised"
            >
              {!done ? <LoadingSpinner size="sm" /> : null}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink">{title}</p>
                <p className="mt-0.5 truncate text-xs text-ink-3">{subtitle}</p>
              </div>
              {isMinimized ? (
                <IconChevronUp size={16} stroke={1.75} className="text-ink-2" />
              ) : (
                <IconChevronDown
                  size={16}
                  stroke={1.75}
                  className="text-ink-2"
                />
              )}
            </button>
            {done && failed > 0 && (
              <button
                type="button"
                onClick={retryAll}
                className={buttonClass("primary", "sm")}
              >
                Retry all
              </button>
            )}
            {done && (
              <IconAction label="Close" onClick={clearCompleted}>
                <IconX size={16} stroke={1.75} />
              </IconAction>
            )}
          </div>

          <div className="h-0.5 w-full bg-raised">
            <div
              className={`h-full transition-[width] duration-500 ease-out ${
                !done ? "bg-accent" : failed > 0 ? "bg-red-400" : "bg-ink-3"
              }`}
              style={{ width: `${done ? 100 : stats.progress}%` }}
            />
          </div>

          {!isMinimized && (
            <div className="max-h-[min(22rem,55dvh)] overflow-y-auto overscroll-contain">
              <ul className="divide-y divide-line">
                {rows.map((file) => (
                  <Row key={file.id} file={file} />
                ))}
              </ul>

              {duplicates.length > 0 && (
                <div className="border-t border-line">
                  <button
                    type="button"
                    onClick={() => setShowDuplicates((v) => !v)}
                    aria-expanded={showDuplicates}
                    className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm text-ink-2 transition-colors hover:bg-raised"
                  >
                    <span>{duplicates.length} already in this album</span>
                    {showDuplicates ? (
                      <IconChevronUp size={16} stroke={1.75} />
                    ) : (
                      <IconChevronDown size={16} stroke={1.75} />
                    )}
                  </button>
                  {showDuplicates && (
                    <ul className="divide-y divide-line border-t border-line">
                      {duplicates.map((file) => (
                        <li
                          key={file.id}
                          className="flex items-center gap-3 px-4 py-2"
                        >
                          <RowThumb file={file} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm text-ink">
                              {file.file.name}
                            </p>
                            <p className="mt-0.5 text-xs text-ink-3">
                              Already in this album
                            </p>
                          </div>
                          <IconAction
                            label="Dismiss"
                            onClick={() => removeFile(file.id)}
                          >
                            <IconX size={16} stroke={1.75} />
                          </IconAction>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {(!done || (slug && success > 0)) && (
                <div className="flex items-center justify-end gap-2 border-t border-line px-3 py-2">
                  {done && slug ? (
                    <Link
                      href={`/events/${slug}`}
                      className={buttonClass("secondary", "sm")}
                    >
                      View in album
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={cancelUpload}
                      className="h-8 rounded-ctl px-3 text-[13px] font-medium text-ink-2 transition-colors hover:bg-raised hover:text-ink"
                    >
                      Cancel all
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
