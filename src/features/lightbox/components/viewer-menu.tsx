"use client";

import {
  IconDots,
  IconEyeOff,
  IconFlag,
  IconTrash,
  IconUserEdit,
} from "@tabler/icons-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { useViewer } from "@/components/layout/viewer-provider";
import { ConfirmDialog } from "@/components/ui/dialog";
import { MenuItem, Popover } from "@/components/ui/menu";
import { notify } from "@/components/ui/notify";
import { canBlur, sendBlurs } from "@/features/blur/drafts";
import { deleteMedia } from "@/features/gallery/actions";
import { ChangeOwnerDialog } from "@/features/gallery/components/change-owner-dialog";
import type { MediaItem } from "@/lib/media-types";
import { ReportDialog } from "./report-dialog";
import { BAR_BUTTON } from "./viewer-bar";

const BlurEditor = dynamic(
  () =>
    import("@/features/blur/components/blur-editor").then(
      (module) => module.BlurEditor,
    ),
  { ssr: false },
);

export function ViewerMenu({
  item,
  onDeleted,
}: {
  item: MediaItem;
  onDeleted: () => void;
}) {
  const viewer = useViewer();
  const [doing, setDoing] = useState<
    "blur" | "report" | "owner" | "delete" | null
  >(null);
  const done = () => setDoing(null);
  if (!viewer) return null;
  const what = item.mimeType.startsWith("video/") ? "video" : "photo";
  return (
    <>
      <Popover
        label="More actions"
        trigger={<IconDots size={22} stroke={3} />}
        buttonClassName={BAR_BUTTON}
        className="w-56"
      >
        {canBlur(item) ? (
          <MenuItem onClick={() => setDoing("blur")}>
            <IconEyeOff stroke={2.25} />
            Blur me
          </MenuItem>
        ) : null}
        <MenuItem onClick={() => setDoing("report")}>
          <IconFlag stroke={2.25} />
          Report
        </MenuItem>
        {viewer.isGlobalAdmin ? (
          <MenuItem onClick={() => setDoing("owner")}>
            <IconUserEdit stroke={2.25} />
            Change owner
          </MenuItem>
        ) : null}
        {item.canDelete ? (
          <MenuItem danger onClick={() => setDoing("delete")}>
            <IconTrash stroke={2.25} />
            Delete
          </MenuItem>
        ) : null}
      </Popover>
      {doing === "blur" ? (
        <BlurEditor
          inPlace
          items={[item]}
          startId={item.id}
          drafts={{}}
          onClose={done}
          onSend={(drafts) => {
            done();
            void sendBlurs(drafts);
          }}
        />
      ) : null}
      {doing === "report" ? (
        <ReportDialog mediaId={item.id} onClose={done} />
      ) : null}
      {doing === "owner" ? (
        <ChangeOwnerDialog
          mediaIds={[item.id]}
          onClose={done}
          onDone={() => {
            done();
            notify("It has a new owner now.");
          }}
        />
      ) : null}
      {doing === "delete" ? (
        <ConfirmDialog
          title={`Delete this ${what}?`}
          confirm="Delete"
          pending="Deleting"
          wait={0}
          onClose={done}
          onConfirm={async () => {
            const result = await deleteMedia([item.id]);
            if (result.success) onDeleted();
            return result;
          }}
        >
          You can't get it back.
        </ConfirmDialog>
      ) : null}
    </>
  );
}
