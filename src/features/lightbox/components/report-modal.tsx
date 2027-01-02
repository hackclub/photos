"use client";
import { IconX } from "@tabler/icons-react";
import { useState } from "react";
import { createPortal } from "react-dom";
import { Button, IconButton } from "@/components/ui/kit";
import { Doodle } from "@/features/faces/components/doodle";
import { createReport } from "@/features/users/report-actions";
import { logger } from "@/lib/client-logger";
import { plainError } from "@/lib/plain-error";

export default function ReportModal({
  mediaId,
  isOpen,
  onClose,
}: {
  mediaId: string;
  isOpen: boolean;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  if (!isOpen) return null;
  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!reason.trim() || sending) return;
    setSending(true);
    setError("");
    try {
      const result = await createReport(mediaId, reason);
      if (result.success) {
        setSent(true);
        setTimeout(() => {
          onClose();
          setSent(false);
          setReason("");
        }, 1800);
      } else setError(plainError(result.error));
    } catch (failure) {
      setError(plainError(null));
      logger.error(failure);
    } finally {
      setSending(false);
    }
  };
  // On top of everything, wherever it was opened from.
  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-end justify-center sm:items-center sm:p-6">
      <button
        type="button"
        aria-label="Close"
        tabIndex={-1}
        className="scrim absolute inset-0 bg-black/75"
        onClick={(event) => {
          event.stopPropagation();
          onClose();
        }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Report this photo"
        className="sheet relative w-full max-w-md rounded-t-[28px] bg-surface p-6 pb-[max(1.5rem,var(--safe-bottom))] text-ink shadow-2xl sm:rounded-[28px]"
      >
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
          <form onSubmit={send}>
            <div className="flex items-center gap-4 pr-10">
              <img
                src={`/media/${mediaId}/thumbnail?size=sm`}
                alt=""
                className="size-16 shrink-0 -rotate-6 rounded-lg object-cover"
              />
              <h2 className="lettering text-2xl leading-tight">
                What's wrong with it?
              </h2>
            </div>
            <textarea
              aria-label="What's wrong with it?"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Only admins will read this"
              // biome-ignore lint/a11y/noAutofocus: it's all there is to do here
              autoFocus
              required
              className="mt-5 h-28 w-full resize-none rounded-panel bg-raised p-4 text-[15px] placeholder:text-ink-3"
            />
            {error ? (
              <p role="alert" className="mt-2 text-sm text-danger">
                {error}
              </p>
            ) : null}
            <Button
              type="submit"
              variant="primary"
              size="lg"
              className="mt-4 w-full"
              disabled={sending || !reason.trim()}
            >
              {sending ? "Sending" : "Send"}
            </Button>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
}
