"use client";

import type { ReactNode } from "react";
import { EmptyState } from "@/components/ui/page";
import { Spinner } from "@/components/ui/spinner";
import { useQuery } from "@/hooks/use-query";

const shortDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
});
const on = (date: Date | string) => shortDate.format(new Date(date));

const REPORTS = {
  resolved: "Sorted out",
  ignored: "An admin left it up",
  pending: "Waiting for an admin",
};
const BLURS = {
  approved: "Blurred",
  rejected: "An admin said no",
  pending: "Waiting for an admin",
};

/** A photo you asked something about, and what came of it. */
function Request({
  photoId,
  title,
  children,
}: {
  photoId?: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <li className="flex items-center gap-4">
      {photoId ? (
        <img
          src={`/media/${photoId}/thumbnail?size=sm`}
          alt=""
          loading="lazy"
          className="size-16 shrink-0 rounded-lg bg-raised object-cover"
        />
      ) : (
        <span className="size-16 shrink-0 rounded-lg bg-raised" />
      )}
      <div className="min-w-0 break-words text-sm text-ink-2">
        <p className="text-[15px] font-semibold text-ink">{title}</p>
        {children}
      </div>
    </li>
  );
}

function Requests({
  rows,
  error,
  empty,
}: {
  rows?: ReactNode[];
  error: string | null;
  empty: { title: string; description: string };
}) {
  if (error) return <EmptyState title="That didn't load" />;
  if (!rows) {
    return (
      <div className="flex justify-center py-12">
        <Spinner size="lg" />
      </div>
    );
  }
  return rows.length > 0 ? (
    <ul className="grid gap-x-8 gap-y-4 sm:grid-cols-2">{rows}</ul>
  ) : (
    <EmptyState {...empty} />
  );
}

export function MyReports() {
  const { data, error } = useQuery("myReports", undefined);
  return (
    <Requests
      error={error}
      empty={{
        title: "Nothing reported",
        description: "If a photo shouldn't be here, open it and press Report.",
      }}
      rows={data?.map((report) => (
        <Request
          key={report.id}
          photoId={report.media?.id}
          title={REPORTS[report.status]}
        >
          <p>
            You said "{report.reason}" on {on(report.createdAt)}
          </p>
          {report.resolutionNotes ? (
            <p className="text-ink">Admin: {report.resolutionNotes}</p>
          ) : null}
        </Request>
      ))}
    />
  );
}

export function MyBlurs() {
  const { data, error } = useQuery("myBlurRequests", undefined);
  return (
    <Requests
      error={error}
      empty={{
        title: "Nothing blurred",
        description:
          "Don't want to be in a photo? Open its album and press Blur me.",
      }}
      rows={data?.map(({ id, media, status, source, createdAt }) => (
        <Request
          key={id}
          photoId={media?.id}
          title={media ? BLURS[status] : "That photo is gone"}
        >
          <p>
            {on(createdAt)}
            {source === "automatic_face" ? ", found by itself" : null}
          </p>
        </Request>
      ))}
    />
  );
}
