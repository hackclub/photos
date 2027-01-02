"use client";

import { IconPlayerPlayFilled } from "@tabler/icons-react";
import { useState } from "react";
import { ConfirmDialog } from "@/components/ui/dialog";
import { MenuItem, RowMenu } from "@/components/ui/menu";
import { Table } from "@/components/ui/table";
import { banUser, resolveReport } from "@/features/admin/actions";
import type { Report } from "@/features/admin/queries";
import { deleteMedia } from "@/features/gallery/actions";
import { Lightbox } from "@/features/lightbox/components/lightbox";
import { useAction } from "@/hooks/use-action";
import { cn } from "@/lib/cn";
import type { MediaItem } from "@/lib/media-types";
import { query } from "@/lib/query";
import { formatDay } from "@/lib/time";
import { toPublicUser } from "@/lib/user-display";
import { Person } from "./person";

/** Photos people said something about. The ones nobody looked at come first. */
export function ReportsAdmin({ reports }: { reports: Report[] }) {
  const [open, setOpen] = useState<MediaItem | null>(null);
  const [doing, setDoing] = useState<{
    report: Report;
    what: "delete" | "ban";
  } | null>(null);
  const [resolve, { pending }] = useAction(resolveReport, { toast: true });
  const close = () => setDoing(null);
  const rows = reports.toSorted(
    (a, b) =>
      Number(b.status === "pending") - Number(a.status === "pending") ||
      b.createdAt.getTime() - a.createdAt.getTime(),
  );
  const look = async (id: string) => {
    const [item] = await query("photos", [id]).catch(() => []);
    setOpen(item ?? null);
  };

  return (
    <>
      <Table
        rows={rows}
        empty={{
          title: "No reports",
          description: "When someone reports a photo, it shows up here.",
        }}
        columns={[
          {
            label: "Report",
            cell: ({ media, reason, createdAt }) => (
              <div className="flex items-center gap-3">
                {media ? (
                  <button
                    type="button"
                    aria-label="Look at it"
                    onClick={() => look(media.id)}
                    className="relative h-12 w-20 shrink-0 overflow-hidden rounded-md bg-raised"
                  >
                    <img
                      src={`/media/${media.id}/thumbnail?size=sm`}
                      alt=""
                      loading="lazy"
                      className="size-full object-cover"
                    />
                    {media.mimeType.startsWith("video/") ? (
                      <IconPlayerPlayFilled
                        size={18}
                        className="absolute inset-0 m-auto text-white drop-shadow"
                      />
                    ) : null}
                  </button>
                ) : (
                  <span className="flex h-12 w-20 shrink-0 items-center justify-center rounded-md bg-raised text-xs text-ink-3">
                    Deleted
                  </span>
                )}
                <div className="min-w-0">
                  <p className="line-clamp-2" title={reason}>
                    {reason}
                  </p>
                  <p className="text-[13px] text-ink-2">
                    {formatDay(createdAt)}
                  </p>
                </div>
              </div>
            ),
          },
          {
            label: "Reported by",
            className: "hidden md:table-cell",
            cell: ({ reporter }) => <Person user={toPublicUser(reporter)} />,
          },
          {
            label: "Uploaded by",
            className: "hidden lg:table-cell",
            cell: ({ media }) =>
              media ? <Person user={toPublicUser(media.uploadedBy)} /> : null,
          },
          {
            label: "Status",
            className: "hidden capitalize sm:table-cell",
            cell: ({ status }) => (
              <span className={cn(status === "pending" && "text-danger")}>
                {status}
              </span>
            ),
          },
        ]}
        menu={(report) =>
          report.status === "pending" ? (
            <RowMenu label="What to do with it">
              <MenuItem
                disabled={pending}
                onClick={() => resolve(report.id, "resolved")}
              >
                Mark resolved
              </MenuItem>
              <MenuItem
                disabled={pending}
                onClick={() => resolve(report.id, "ignored")}
              >
                Ignore
              </MenuItem>
              {report.media ? (
                <>
                  <MenuItem
                    danger
                    onClick={() => setDoing({ report, what: "delete" })}
                  >
                    Delete the photo
                  </MenuItem>
                  <MenuItem
                    danger
                    onClick={() => setDoing({ report, what: "ban" })}
                  >
                    Ban the uploader
                  </MenuItem>
                </>
              ) : null}
            </RowMenu>
          ) : null
        }
      />
      {open ? (
        <Lightbox
          items={[open]}
          currentId={open.id}
          origin={null}
          getThumb={() => null}
          onChange={() => {}}
          onNearEnd={() => {}}
          onClose={() => setOpen(null)}
          onDeleted={() => setOpen(null)}
          onPatched={(_, changes) => setOpen({ ...open, ...changes })}
        />
      ) : null}
      {doing?.report.media ? (
        <ResolveDialog {...doing} media={doing.report.media} onClose={close} />
      ) : null}
    </>
  );
}

function ResolveDialog({
  report,
  media,
  what,
  onClose,
}: {
  report: Report;
  media: NonNullable<Report["media"]>;
  what: "delete" | "ban";
  onClose: () => void;
}) {
  const uploader = toPublicUser(media.uploadedBy);
  const isBan = what === "ban";
  return (
    <ConfirmDialog
      title={isBan ? `Ban ${uploader.name}?` : "Delete this photo?"}
      confirm={isBan ? "Ban them" : "Delete it"}
      pending={isBan ? "Banning…" : "Deleting…"}
      onClose={onClose}
      onConfirm={async () => {
        const result = isBan
          ? await banUser(uploader.id, {
              reason: `Reported: ${report.reason}`.slice(0, 1000),
              deleteContent: false,
            })
          : await deleteMedia([media.id]);
        // A deleted photo takes its reports with it.
        return result.success && isBan
          ? resolveReport(report.id, "resolved")
          : result;
      }}
    >
      {isBan
        ? "They can't use Hack Club Photos anymore. What they added stays until you delete it."
        : "For everyone, and for good."}
    </ConfirmDialog>
  );
}
