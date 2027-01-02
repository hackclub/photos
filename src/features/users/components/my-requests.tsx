"use client";

import type { ReactNode } from "react";
import { Problem } from "@/components/ui/field";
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

/** Photos you reported or wanted blurred, and what came of it. */
export function MyRequests() {
  const reports = useQuery("myReports", undefined);
  const blurs = useQuery("myBlurRequests", undefined);
  const rows = [
    ...(blurs.data ?? []).map(({ id, media, status, source, createdAt }) => (
      <Request
        key={id}
        photoId={media?.id}
        title={media ? BLURS[status] : "That photo is gone"}
      >
        <p>
          You wanted to be blurred, {on(createdAt)}
          {source === "automatic_face" ? ". We found you by ourselves." : null}
        </p>
      </Request>
    )),
    ...(reports.data ?? []).map((report) => (
      <Request
        key={report.id}
        photoId={report.media?.id}
        title={REPORTS[report.status]}
      >
        <p>
          You said "{report.reason}", {on(report.createdAt)}
        </p>
        {report.resolutionNotes ? (
          <p className="text-ink">Admin: {report.resolutionNotes}</p>
        ) : null}
      </Request>
    )),
  ];
  const error = reports.error ?? blurs.error;
  if (rows.length === 0 && !error) return null;
  return (
    <section className="mt-10">
      <h2 className="lettering mb-3 text-2xl text-ink">What you asked for</h2>
      <Problem>{error}</Problem>
      <ul className="grid gap-4">{rows}</ul>
    </section>
  );
}
