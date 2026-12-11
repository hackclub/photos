"use client";
import { IconDownload, IconRefresh, IconTrash } from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  cancelDataExport,
  deleteExport,
  requestDataExport,
} from "@/app/actions/data-export";
import { buttonClass } from "@/components/ui/button-class";
import { Button, PageHeader } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { logger } from "@/lib/client-logger";

interface Export {
  id: string;
  status: "pending" | "processing" | "completed" | "failed" | "cancelled";
  createdAt: Date;
  completedAt: Date | null;
  downloadUrl?: string | null;
}
export default function DataExportClient({
  latestExport,
}: {
  latestExport: Export | null;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handleRequestExport = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await requestDataExport();
      if (result.success) {
        router.refresh();
      } else {
        setError(result.error || "Failed to request export");
      }
    } catch (err) {
      setError("An unexpected error occurred");
      logger.error(err);
    } finally {
      setLoading(false);
    }
  };
  const handleCancelExport = async (id: string) => {
    if (!confirm("Are you sure you want to cancel this export?")) return;
    setLoading(true);
    try {
      const result = await cancelDataExport(id);
      if (result.success) {
        router.refresh();
      } else {
        setError(result.error || "Failed to cancel export");
      }
    } catch (err) {
      setError("An unexpected error occurred");
      logger.error(err);
    } finally {
      setLoading(false);
    }
  };
  const handleDeleteExport = async (id: string) => {
    if (!confirm("Are you sure you want to delete this export?")) return;
    setLoading(true);
    try {
      const result = await deleteExport(id);
      if (result.success) {
        router.refresh();
      } else {
        setError(result.error || "Failed to delete export");
      }
    } catch (err) {
      setError("An unexpected error occurred");
      logger.error(err);
    } finally {
      setLoading(false);
    }
  };
  const isExportExpired =
    latestExport?.completedAt &&
    Date.now() - new Date(latestExport.completedAt).getTime() >
      48 * 60 * 60 * 1000;
  const inProgress =
    latestExport?.status === "pending" || latestExport?.status === "processing";
  return (
    <div className="max-w-3xl pb-16">
      <PageHeader
        title="Export your data"
        description="Download a copy of your photos, videos and profile information as a single zip file."
      />

      <div className="space-y-6 px-4 sm:px-6">
        <section className="rounded-panel border border-line bg-surface p-5">
          <h2 className="text-sm font-medium text-ink">What's included</h2>
          <ul className="mt-3 space-y-1.5 text-sm text-ink-2">
            <li>Your profile details and bio</li>
            <li>Every photo and video you uploaded, in original quality</li>
            <li>Albums you've joined or created</li>
            <li>Your comments, likes and mentions</li>
            <li>Your API keys and settings</li>
          </ul>
          <p className="mt-4 text-sm text-ink-3">
            Saved face templates and face-recognition data are not included for
            security. You can delete all face data from the privacy panel on
            your profile.
          </p>
          <p className="mt-2 text-sm text-ink-3">
            The download link expires after 48 hours. You can request a new
            export at any time.
          </p>
        </section>

        <section className="rounded-panel border border-line bg-surface p-5">
          <h2 className="text-sm font-medium text-ink">Export</h2>

          {error && (
            <p className="mt-3 rounded-ctl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
              {error}
            </p>
          )}

          {!latestExport || isExportExpired ? (
            <div className="mt-3">
              <p className="mb-4 text-sm text-ink-2">
                We'll compile everything into a zip file. If you have a lot of
                photos, it can take a few minutes.
              </p>
              <Button
                variant="primary"
                onClick={handleRequestExport}
                disabled={loading}
              >
                {loading ? (
                  <LoadingSpinner size="sm" />
                ) : (
                  <IconDownload size={16} stroke={1.75} />
                )}
                Start export
              </Button>
            </div>
          ) : (
            <div className="mt-3">
              {latestExport.status === "pending" ||
              latestExport.status === "processing" ? (
                <LoadingSpinner size="lg" />
              ) : null}
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-sm font-medium capitalize text-ink">
                  {latestExport.status === "processing"
                    ? "Preparing your export"
                    : latestExport.status === "completed"
                      ? "Your export is ready"
                      : `Export ${latestExport.status}`}
                </h3>
                <span className="text-xs text-ink-3">
                  {new Date(latestExport.createdAt).toLocaleDateString()}{" "}
                  {new Date(latestExport.createdAt).toLocaleTimeString()}
                </span>
              </div>

              <p className="mt-1.5 text-sm text-ink-2">
                {latestExport.status === "pending" &&
                  "Your export is queued and will start shortly."}
                {latestExport.status === "processing" &&
                  "We're gathering your files and zipping them up. This can take a while."}
                {latestExport.status === "completed" &&
                  "Your zip file is ready. The link expires in 48 hours."}
                {latestExport.status === "failed" &&
                  "Something went wrong while preparing your export. Try again later."}
                {latestExport.status === "cancelled" &&
                  "This export was cancelled."}
              </p>

              <div className="mt-4 flex flex-wrap gap-2">
                {latestExport.status === "completed" &&
                  latestExport.downloadUrl && (
                    <>
                      <a
                        href={latestExport.downloadUrl}
                        className={buttonClass("primary")}
                      >
                        <IconDownload size={16} stroke={1.75} />
                        Download zip
                      </a>
                      <Button
                        onClick={() => handleDeleteExport(latestExport.id)}
                        disabled={loading}
                      >
                        <IconTrash size={16} stroke={1.75} />
                        Delete
                      </Button>
                    </>
                  )}

                {inProgress && (
                  <>
                    <Button
                      onClick={() => handleCancelExport(latestExport.id)}
                      disabled={loading}
                    >
                      Cancel
                    </Button>
                    <Button variant="ghost" onClick={() => router.refresh()}>
                      <IconRefresh size={16} stroke={1.75} />
                      Check status
                    </Button>
                  </>
                )}

                {(latestExport.status === "failed" ||
                  latestExport.status === "cancelled") && (
                  <>
                    <Button
                      variant="primary"
                      onClick={handleRequestExport}
                      disabled={loading}
                    >
                      {loading ? (
                        <LoadingSpinner size="sm" />
                      ) : (
                        <IconRefresh size={16} stroke={1.75} />
                      )}
                      Try again
                    </Button>
                    <Button
                      onClick={() => handleDeleteExport(latestExport.id)}
                      disabled={loading}
                    >
                      <IconTrash size={16} stroke={1.75} />
                      Delete
                    </Button>
                  </>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
