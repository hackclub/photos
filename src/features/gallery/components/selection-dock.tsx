"use client";

import {
  IconDownload,
  IconTrash,
  IconUserEdit,
  IconX,
} from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { useViewer } from "@/components/layout/viewer-provider";
import { Button, IconButton } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { notify } from "@/components/ui/notify";
import { deleteMedia, getDownloadUrl } from "@/features/gallery/actions";
import type { useSelection } from "@/features/gallery/lib/use-selection";
import { saveFile } from "@/lib/save-file";
import { ChangeOwnerDialog } from "./change-owner-dialog";
import { PickedStack } from "./picked-stack";

const MOST_DOWNLOADS = 25;

async function download(items: { id: string }[]) {
  if (items.length > MOST_DOWNLOADS) {
    return notify(`${MOST_DOWNLOADS} at a time, please.`);
  }
  for (const { id } of items) {
    const { url } = await getDownloadUrl(id);
    if (!url) continue;
    saveFile(url);
    // Browsers drop downloads that start all at once.
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

/** What you can do with the photos you picked. */
export function SelectionDock({
  selection,
  getThumb,
  onDeleted,
}: {
  selection: ReturnType<typeof useSelection>;
  getThumb: (id: string) => HTMLElement | null;
  onDeleted: (ids: string[]) => void;
}) {
  const viewer = useViewer();
  const [asking, setAsking] = useState<"delete" | "owner" | null>(null);
  const { items, picked, clear } = selection;
  const ids = items.map((item) => item.id);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) clear();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [clear]);

  return (
    <div
      data-selection-dock
      role="toolbar"
      aria-label="Selected photos"
      className="fixed inset-x-0 bottom-[max(0.75rem,var(--safe-bottom))] z-40 flex justify-center px-3"
    >
      <div className="selection-dock flex h-16 items-center gap-1 rounded-full bg-raised pl-2 pr-2.5 text-ink shadow-[0_16px_40px_-6px_rgb(0_0_0/0.9)] sm:gap-2">
        <IconButton label="Clear selection" onClick={clear}>
          <IconX size={22} stroke={3} />
        </IconButton>
        <PickedStack items={items} order={picked} getThumb={getThumb} />
        <p className="whitespace-nowrap pr-2 text-[15px] font-semibold sm:pr-4">
          <span
            key={picked.size}
            className="animate-roll inline-block tabular-nums"
          >
            {picked.size}
          </span>{" "}
          selected
        </p>
        <Button onClick={() => download(items)} aria-label="Download">
          <IconDownload size={18} stroke={2.5} />
          <span className="max-sm:hidden">Download</span>
        </Button>
        {viewer?.isGlobalAdmin ? (
          <Button onClick={() => setAsking("owner")} aria-label="Change owner">
            <IconUserEdit size={18} stroke={2.5} />
            <span className="max-sm:hidden">Change owner</span>
          </Button>
        ) : null}
        {items.length > 0 && items.every((item) => item.canDelete) ? (
          <Button
            variant="danger"
            onClick={() => setAsking("delete")}
            aria-label="Delete"
          >
            <IconTrash size={18} stroke={2.5} />
            <span className="max-sm:hidden">Delete</span>
          </Button>
        ) : null}
      </div>
      {asking === "owner" ? (
        <ChangeOwnerDialog
          mediaIds={ids}
          onClose={() => setAsking(null)}
          onDone={() => {
            notify("They have a new owner now.");
            setAsking(null);
            clear();
          }}
        />
      ) : null}
      {asking === "delete" ? (
        <ConfirmDialog
          title={
            ids.length === 1
              ? "Delete this photo?"
              : `Delete ${ids.length} photos?`
          }
          confirm="Delete"
          pending="Deleting"
          wait={0}
          onClose={() => setAsking(null)}
          onConfirm={async () => {
            const result = await deleteMedia(ids);
            if (result.success) onDeleted(ids);
            return result;
          }}
        >
          You can't get {ids.length === 1 ? "it" : "them"} back.
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
