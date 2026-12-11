"use client";
import { useEffect, useState } from "react";
import { getUserReports } from "@/app/actions/reports";
import { EmptyState } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { logger } from "@/lib/client-logger";

interface Report {
  id: string;
  reason: string;
  status: "pending" | "resolved" | "ignored";
  createdAt: Date;
  resolutionNotes?: string | null;
  media: {
    id: string;
    filename: string;
  };
}
export default function UserReports() {
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const fetchReports = async () => {
      try {
        const result = await getUserReports();
        if (result.success && result.reports) {
          setReports(result.reports as any);
        }
      } catch (error) {
        logger.error("Error fetching reports:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchReports();
  }, []);
  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <LoadingSpinner />
      </div>
    );
  }
  if (reports.length === 0) {
    return (
      <EmptyState
        title="No reports"
        description="You haven't submitted any reports."
      />
    );
  }
  return (
    <ul className="mx-auto max-w-3xl divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
      {reports.map((report) => (
        <li key={report.id} className="px-4 py-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-ink">
                Report on{" "}
                {report.media ? report.media.filename : "deleted media"}
              </p>
              <p className="mt-0.5 text-xs text-ink-3">
                {new Date(report.createdAt).toLocaleDateString("en-US", {
                  year: "numeric",
                  month: "short",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            </div>
            <StatusLabel status={report.status} />
          </div>
          <p className="mt-2 text-sm text-ink-2">
            <span className="mr-2 text-xs text-ink-3">Reason</span>
            {report.reason}
          </p>
          {report.resolutionNotes && (
            <p className="mt-1.5 text-sm text-ink-2">
              <span className="mr-2 text-xs text-ink-3">Admin note</span>
              {report.resolutionNotes}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

function StatusLabel({ status }: { status: string }) {
  const map: Record<string, { text: string; className: string }> = {
    resolved: { text: "Resolved", className: "text-emerald-400" },
    ignored: { text: "Ignored", className: "text-ink-3" },
    pending: { text: "Pending", className: "text-amber-400" },
  };
  const { text, className } = map[status] ?? map.pending;
  return (
    <span className={`shrink-0 text-xs font-medium ${className}`}>{text}</span>
  );
}
