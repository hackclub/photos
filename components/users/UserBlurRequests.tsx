"use client";
import { useEffect, useState } from "react";
import { getUserBlurRequests } from "@/app/actions/blur-requests";
import { EmptyState } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";

type Request = {
  id: string;
  mediaId?: string | null;
  status: "pending" | "approved" | "rejected";
  source: "manual" | "face" | "automatic_face";
  createdAt: Date;
  media: { filename: string } | null;
};

const STATUS: Record<Request["status"], string> = {
  approved: "Blurred",
  rejected: "An admin said no",
  pending: "Waiting for an admin",
};

export const shortDate = (date: Date) =>
  new Date(date).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });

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
        <LoadingSpinner size="lg" />
      </div>
    );
  if (requests.length === 0) {
    return (
      <EmptyState
        title="Nothing blurred"
        description="Don't want to be in a photo? Open its album and press Blur me."
      />
    );
  }
  return (
    <ul className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
      {requests.map((request) => (
        <li key={request.id} className="flex items-center gap-4">
          <SmallPrint id={request.media ? request.mediaId : null} />
          <div className="min-w-0">
            <p className="text-[15px] font-semibold text-ink">
              {request.media ? STATUS[request.status] : "That photo is gone"}
            </p>
            <p className="text-sm text-ink-2">
              {shortDate(request.createdAt)}
              {request.source === "automatic_face" ? ", found by itself" : ""}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The photo something is about, or the empty spot where it was. */
export function SmallPrint({ id }: { id?: string | null }) {
  return id ? (
    <img
      src={`/media/${id}/thumbnail?size=sm`}
      alt=""
      loading="lazy"
      className="size-16 shrink-0 rounded-lg bg-raised object-cover"
    />
  ) : (
    <span className="size-16 shrink-0 rounded-lg bg-raised" />
  );
}
