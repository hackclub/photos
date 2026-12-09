"use client";
import { IconCheck, IconX } from "@tabler/icons-react";
import { createPortal } from "react-dom";
import LoadingQuip from "@/components/ui/LoadingQuip";
import LoadingSpinner from "@/components/ui/LoadingSpinner";

interface ServerActionModalProps {
  isOpen: boolean;
  isLoading: boolean;
  isSuccess: boolean;
  title: string;
  message?: string;
  successTitle?: string;
  successMessage?: string;
  type?: "download" | "delete" | "upload";
  progress?: {
    current: number;
    total: number;
  } | null;
  onClose?: () => void;
}
export default function ServerActionModal({
  isOpen,
  isSuccess,
  title,
  message,
  successTitle = "Done",
  successMessage = "Operation completed successfully.",
  type = "download",
  progress,
  onClose,
}: ServerActionModalProps) {
  if (!isOpen) return null;
  // Portal so a header's stacking context cannot trap it under the page.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center sm:p-4">
      <div className="relative max-h-[calc(100dvh-1.5rem)] w-full max-w-sm overflow-y-auto rounded-2xl border border-line-strong bg-surface p-6 text-center">
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute right-3 top-3 flex size-8 items-center justify-center rounded-full text-ink-2 transition-colors hover:bg-raised hover:text-ink"
          >
            <IconX size={18} stroke={1.75} />
          </button>
        )}

        {isSuccess ? (
          <IconCheck
            size={28}
            stroke={1.75}
            className="mx-auto mb-3 text-emerald-400"
          />
        ) : (
          <div className="mb-4 flex justify-center">
            <LoadingSpinner size="lg" />
          </div>
        )}

        <h2 className="text-base font-semibold text-ink">
          {isSuccess ? successTitle : title}
        </h2>
        <p className="mt-1.5 text-sm text-ink-2">
          {isSuccess ? successMessage : message}
        </p>
        {progress && !isSuccess && (
          <p className="mt-2 text-xs text-ink-3">
            {progress.current} files processed
          </p>
        )}
        {!isSuccess && !message && (
          <LoadingQuip type={type} className="mt-1" showSpinner={false} />
        )}

        {onClose && !isSuccess && (
          <button
            type="button"
            onClick={onClose}
            className="mt-5 h-9 rounded-ctl px-3.5 text-sm font-medium text-ink-2 transition-colors hover:bg-raised hover:text-ink"
          >
            Cancel
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}
