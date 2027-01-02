"use client";
import { useEffect, useState } from "react";
import { EmptyState } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/loading-spinner";
import {
  SmallPrint,
  shortDate,
} from "@/features/blur/components/user-blur-requests";
import { getUserReports } from "@/features/users/report-actions";
import { logger } from "@/lib/client-logger";

interface Report {
  id: string;
  reason: string;
  status: "pending" | "resolved" | "ignored";
  createdAt: Date;
  resolutionNotes?: string | null;
  media: { id: string; filename: string } | null;
}

const STATUS: Record<Report["status"], string> = {
  resolved: "Sorted out",
  ignored: "An admin left it up",
  pending: "Waiting for an admin",
};

export default function UserReports() {
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    getUserReports()
      .then((result) => {
        if (result.success && result.reports)
          setReports(result.reports as unknown as Report[]);
      })
      .catch((error) => logger.error("Error fetching reports:", error))
      .finally(() => setLoading(false));
  }, []);
  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <LoadingSpinner size="lg" />
      </div>
    );
  }
  if (reports.length === 0) {
    return (
      <EmptyState
        title="Nothing reported"
        description="If a photo shouldn't be here, open it and press Report."
      />
    );
  }
  return (
    <ul className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
      {reports.map((report) => (
        <li key={report.id} className="flex gap-4">
          <SmallPrint id={report.media?.id} />
          <div className="min-w-0">
            <p className="text-[15px] font-semibold text-ink">
              {STATUS[report.status]}
            </p>
            <p className="break-words text-sm text-ink-2">
              You said "{report.reason}" on {shortDate(report.createdAt)}
            </p>
            {report.resolutionNotes ? (
              <p className="break-words text-sm text-ink">
                Admin: {report.resolutionNotes}
              </p>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
