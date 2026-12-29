"use client";
import { IconX } from "@tabler/icons-react";
import { type ReactNode, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { buttonClass } from "@/components/ui/button-class";
import { cn } from "@/lib/cn";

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
    <div className="scrim fixed inset-0 z-[110] flex items-end justify-center bg-black/75 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center sm:p-4">
      <div className="sheet max-h-[calc(100dvh-1.5rem)] w-full max-w-md overflow-y-auto rounded-[28px] bg-surface shadow-2xl">
        <div className="flex items-center justify-between px-5 pt-5">
          <h2 className="lettering text-2xl leading-tight text-ink">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 flex size-10 shrink-0 items-center justify-center rounded-full text-ink-2 transition-colors hover:bg-raised hover:text-ink"
          >
            <IconX size={20} stroke={2.5} />
          </button>
        </div>

        <div className="px-5 py-3 text-[15px] text-ink-2">
          {typeof message === "string" ? <p>{message}</p> : message}
        </div>

        <div className="flex flex-col-reverse gap-2 px-5 pb-5 pt-2 sm:flex-row sm:items-center sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className={buttonClass("ghost")}
          >
            {cancelText}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={timeLeft > 0 || disabled}
            className={buttonClass(
              danger ? "delete" : "primary",
              "md",
              cn("min-w-28", confirmButtonClass),
            )}
          >
            {timeLeft > 0 ? `Wait ${timeLeft}` : confirmText}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
