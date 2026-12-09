"use client";
import { IconX } from "@tabler/icons-react";
import { type ReactNode, useEffect, useState } from "react";
import { createPortal } from "react-dom";

interface ConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string | ReactNode;
  confirmText?: ReactNode;
  cancelText?: string;
  danger?: boolean;
  timerSeconds?: number;
  confirmButtonClass?: string;
  disabled?: boolean;
}
export default function ConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmText = "Confirm",
  cancelText = "Cancel",
  danger = true,
  timerSeconds = 3,
  confirmButtonClass,
  disabled = false,
}: ConfirmModalProps) {
  const [timeLeft, setTimeLeft] = useState(timerSeconds);
  useEffect(() => {
    if (!isOpen) {
      setTimeLeft(timerSeconds);
      return;
    }
    if (timeLeft <= 0) return;
    const timer = setInterval(() => {
      setTimeLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [isOpen, timeLeft, timerSeconds]);
  const handleConfirm = () => {
    if (timeLeft > 0 || disabled) return;
    onConfirm();
  };
  if (!isOpen) return null;
  // Portal: a parent with its own stacking context (e.g. a banner header) must
  // not trap the overlay underneath later page content.
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center sm:p-4">
      <div className="max-h-[calc(100dvh-1.5rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-line-strong bg-surface">
        <div className="flex items-center justify-between px-5 pt-5">
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 flex size-8 items-center justify-center rounded-full text-ink-2 transition-colors hover:bg-raised hover:text-ink"
          >
            <IconX size={18} stroke={1.75} />
          </button>
        </div>

        <div className="px-5 py-3 text-sm text-ink-2">
          {typeof message === "string" ? <p>{message}</p> : message}
        </div>

        <div className="flex flex-col-reverse gap-2 px-5 pb-5 pt-2 sm:flex-row sm:items-center sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-ctl px-3.5 text-sm font-medium text-ink-2 transition-colors hover:bg-raised hover:text-ink"
          >
            {cancelText}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={timeLeft > 0 || disabled}
            className={`h-9 min-w-[110px] rounded-ctl px-3.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
              confirmButtonClass ||
              (danger
                ? "bg-red-600 text-white hover:bg-red-700"
                : "border border-line bg-raised text-ink hover:bg-hover")
            }`}
          >
            {timeLeft > 0 ? `Wait ${timeLeft}s…` : confirmText}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
