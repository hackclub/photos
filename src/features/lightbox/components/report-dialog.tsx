"use client";

import { IconX } from "@tabler/icons-react";
import { useState } from "react";
import { Button, IconButton } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";
import { Problem, Textarea } from "@/components/ui/field";
import { Doodle } from "@/features/faces/components/doodle";
import { createReport } from "@/features/gallery/actions";
import { useAction } from "@/hooks/use-action";

export function ReportDialog({
  mediaId,
  onClose,
}: {
  mediaId: string;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [sent, setSent] = useState(false);
  const [send, { pending, error }] = useAction(createReport, {
    onSuccess: () => {
      setSent(true);
      setTimeout(onClose, 1800);
    },
  });
  return (
    <Modal
      onClose={onClose}
      aria-label="Report this photo"
      className="items-end sm:items-center sm:p-6"
    >
      <div className="sheet relative w-full max-w-md rounded-t-[28px] bg-surface p-6 pb-[max(1.5rem,var(--safe-bottom))] text-ink shadow-2xl sm:rounded-[28px]">
        <IconButton
          label="Close"
          onClick={onClose}
          className="absolute right-3 top-3"
        >
          <IconX size={20} stroke={2.5} />
        </IconButton>
        {sent ? (
          <div className="flex flex-col items-center py-6 text-center">
            <Doodle className="size-28" mood="happy" />
            <h2 className="lettering mt-4 text-3xl">Thanks!</h2>
            <p className="mt-1 text-[15px] text-ink-2">
              An admin will look at it.
            </p>
          </div>
        ) : (
          <form action={() => void send(mediaId, reason.trim())}>
            <div className="mb-5 flex items-center gap-4 pr-10">
              <img
                src={`/media/${mediaId}/thumbnail?size=sm`}
                alt=""
                className="size-16 shrink-0 -rotate-6 rounded-lg object-cover"
              />
              <h2 className="lettering text-2xl leading-tight">
                What's wrong with it?
              </h2>
            </div>
            <Textarea
              data-autofocus
              required
              aria-label="What's wrong with it?"
              placeholder="Only admins will read this"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
            <Problem>{error}</Problem>
            <Button
              type="submit"
              variant="primary"
              size="lg"
              className="mt-4 w-full"
              disabled={!reason.trim()}
              pending={pending && "Sending"}
            >
              Send
            </Button>
          </form>
        )}
      </div>
    </Modal>
  );
}
