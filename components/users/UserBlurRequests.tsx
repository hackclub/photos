"use client";
import { useEffect, useState } from "react";
import { getUserBlurRequests } from "@/app/actions/blur-requests";
import { EmptyState } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";

type Request = {
  id: string;
  status: "pending" | "approved" | "rejected";
  source: "manual" | "face" | "automatic_face";
  createdAt: Date;
  media: { filename: string } | null;
};

const STATUS_LABEL: Record<string, { text: string; className: string }> = {
  approved: { text: "Approved", className: "text-emerald-400" },
  rejected: { text: "Rejected", className: "text-ink-3" },
  pending: { text: "Pending", className: "text-amber-400" },
};

export default function UserBlurRequests() {
  const [requests, setRequests] = useState<Request[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    void getUserBlurRequests().then((result) => {
      if (result.success && result.requests)
        setRequests(result.requests as Request[]);
      setLoading(false);
    });
  }, []);
  if (loading)
    return (
      <div className="flex justify-center py-12">
        <LoadingSpinner />
      </div>
    );
  if (requests.length === 0) {
    return (
      <EmptyState
        title="No blur requests"
        description="You haven't submitted any blur requests."
      />
    );
  }
  return (
    <ul className="mx-auto max-w-3xl divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
      {requests.map((request) => {
        const status = STATUS_LABEL[request.status] ?? STATUS_LABEL.pending;
        return (
          <li
            key={request.id}
            className="flex items-start justify-between gap-3 px-4 py-3"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-ink">
                Blur request for {request.media?.filename || "deleted media"}
              </p>
              <p className="mt-0.5 text-xs text-ink-3">
                {new Date(request.createdAt).toLocaleString()}
                {request.source !== "manual"
                  ? ` · ${
                      request.source === "face"
                        ? "Face-matched"
                        : "Matched automatically"
                    }`
                  : ""}
              </p>
            </div>
            <span
              className={`shrink-0 text-xs font-medium ${status.className}`}
            >
              {status.text}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
