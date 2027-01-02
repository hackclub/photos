"use client";

import {
  IconDots,
  IconEyeOff,
  IconFlag,
  IconTrash,
  IconUserEdit,
} from "@tabler/icons-react";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import LoadingSpinner from "@/components/ui/loading-spinner";
import { canBlur, sendBlurs } from "@/features/blur/drafts";
import ChangeOwnerModal from "@/features/gallery/components/change-owner-modal";
import { deleteMedia } from "@/features/gallery/media-actions";
import { cn } from "@/lib/cn";
import type { MediaItem } from "@/lib/media-types";
import ReportModal from "./report-modal";

const BlurEditor = dynamic(
  () => import("@/features/blur/components/blur-editor"),
  {
    ssr: false,
  },
);

type Viewer = { id: string; isAdmin: boolean } | null;

// ---------------------------------------------------------------- menu ----
export function LightboxMenu({
  item,
  viewer,
  onDeleted,
  onMessage,
  onPatched,
}: {
  item: MediaItem;
  viewer: Viewer;
  onDeleted: () => void;
  onMessage: (message: string) => void;
  onPatched: (patch: Partial<MediaItem>) => void;
}) {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [report, setReport] = useState(false);
  const [owner, setOwner] = useState(false);
  const [blurring, setBlurring] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) {
        setOpen(false);
        setConfirming(false);
      }
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [open]);

  const remove = async () => {
    setBusy(true);
    const result = await deleteMedia(item.id);
    setBusy(false);
    if (result && "success" in result && !result.success) {
      onMessage("Couldn't delete this photo");
      return;
    }
    setOpen(false);
    onDeleted();
  };

  const entries = [
    viewer && canBlur(item)
      ? {
          key: "blur",
          label: "Blur me",
          icon: <IconEyeOff size={19} stroke={2.25} />,
          run: () => {
            setOpen(false);
            setBlurring(true);
          },
        }
      : null,
    viewer
      ? {
          key: "report",
          label: "Report",
          icon: <IconFlag size={19} stroke={2.25} />,
          run: () => {
            setOpen(false);
            setReport(true);
          },
        }
      : null,
    viewer?.isAdmin
      ? {
          key: "owner",
          label: "Change owner",
          icon: <IconUserEdit size={19} stroke={2.25} />,
          run: () => {
            setOpen(false);
            setOwner(true);
          },
        }
      : null,
  ].filter(Boolean) as {
    key: string;
    label: string;
    icon: React.ReactNode;
    run: () => void;
  }[];

  if (entries.length === 0 && !item.canDelete) return null;

  return (
    <div ref={ref} className="relative" data-no-gesture>
      <button
        type="button"
        aria-label="More actions"
        onClick={() => setOpen((value) => !value)}
        className={cn(
          "inline-flex size-10 items-center justify-center rounded-full text-ink transition-[transform,background-color] duration-200 ease-snap hover:bg-white/15 jiggly:active:scale-85",
          open && "bg-white/15",
        )}
      >
        <IconDots size={22} stroke={3} />
      </button>
      {open ? (
        <div className="menu animate-pop absolute right-0 top-12 z-50 w-56 origin-top-right rounded-panel bg-raised p-2 shadow-2xl [--from-tilt:4deg]">
          {entries.map((entry) => (
            <button
              key={entry.key}
              type="button"
              onClick={entry.run}
              className="flex w-full items-center gap-3 rounded-ctl px-3 py-2.5 text-left text-[15px] font-semibold text-ink hover:bg-hover"
            >
              {entry.icon}
              {entry.label}
            </button>
          ))}
          {item.canDelete ? (
            confirming ? (
              <div className="border-t border-line p-2">
                <p className="px-1 pb-2 text-xs text-ink-2">
                  Delete this{" "}
                  {item.mimeType.startsWith("video/") ? "video" : "photo"} for
                  good?
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={remove}
                    className="h-8 flex-1 rounded-full bg-ink text-[13px] font-medium text-outline hover:bg-white disabled:opacity-60"
                  >
                    {busy ? (
                      <LoadingSpinner size="sm" label="Deleting…" />
                    ) : (
                      "Delete"
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirming(false)}
                    className="h-8 flex-1 rounded-ctl bg-hover text-[13px] text-ink"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirming(true)}
                className="flex w-full items-center gap-3 rounded-ctl px-3 py-2.5 text-left text-[15px] font-semibold text-danger hover:bg-hover"
              >
                <IconTrash size={19} stroke={2.25} />
                Delete
              </button>
            )
          ) : null}
        </div>
      ) : null}
      {blurring ? (
        <BlurEditor
          inPlace
          items={[item]}
          startId={item.id}
          drafts={{}}
          onClose={() => setBlurring(false)}
          onSend={(drafts) => {
            setBlurring(false);
            void sendBlurs(drafts);
          }}
        />
      ) : null}
      {report ? (
        <ReportModal
          mediaId={item.id}
          isOpen={report}
          onClose={() => setReport(false)}
        />
      ) : null}
      {owner ? (
        <ChangeOwnerModal
          isOpen={owner}
          mediaIds={[item.id]}
          onClose={() => setOwner(false)}
          onComplete={() => {
            setOwner(false);
            onPatched({});
            onMessage("Owner updated");
          }}
        />
      ) : null}
    </div>
  );
}
