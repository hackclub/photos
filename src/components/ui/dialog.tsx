"use client";

import { IconX } from "@tabler/icons-react";
import {
  type ComponentProps,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { type Result, useAction } from "@/hooks/use-action";
import { cn } from "@/lib/cn";
import { Button, IconButton } from "./button";
import { Problem } from "./field";

const SIZES = {
  sm: "max-w-md",
  md: "max-w-2xl",
  lg: "max-w-5xl",
};

/**
 * A native modal: the browser puts it over everything, keeps the focus inside
 * and gives it back afterwards. Render it while it should be open.
 */
export function Modal({
  onClose,
  locked = false,
  className,
  children,
  ...props
}: Omit<ComponentProps<"dialog">, "onClose"> & {
  onClose: () => void;
  /** Something is running that closing would cut off. */
  locked?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    // Otherwise the browser picks the first button, which is "Close".
    const first = dialog.querySelector<HTMLElement>("[data-autofocus]");
    (first ?? dialog).focus();
    return () => dialog.close();
  }, []);
  const leave = () => {
    if (!locked) onClose();
  };
  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        leave();
      }}
      onPointerDown={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget) leave();
      }}
      // React bubbles through portals and the top layer. The page must not see
      // what happens in here.
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      className={cn("modal", className)}
      {...props}
    >
      {children}
    </dialog>
  );
}

export function Dialog({
  title,
  onClose,
  locked,
  size = "sm",
  footer,
  className,
  children,
}: {
  title: ReactNode;
  onClose: () => void;
  locked?: boolean;
  size?: keyof typeof SIZES;
  /** Buttons that stay in view while the rest scrolls. */
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <Modal
      onClose={onClose}
      locked={locked}
      aria-labelledby={id}
      className="items-end p-3 pb-[max(0.75rem,var(--safe-bottom))] sm:items-center sm:p-4"
    >
      <div
        className={cn(
          "sheet flex max-h-[calc(100dvh-1.5rem)] w-full flex-col overflow-hidden rounded-[28px] bg-surface shadow-2xl",
          SIZES[size],
        )}
      >
        <header className="flex items-center justify-between gap-3 px-5 pb-1 pt-4">
          <h2
            id={id}
            className="lettering min-w-0 text-2xl leading-tight text-ink"
          >
            {title}
          </h2>
          <IconButton
            label="Close"
            onClick={onClose}
            disabled={locked}
            className="-mr-2"
          >
            <IconX size={20} stroke={2.5} />
          </IconButton>
        </header>
        <div
          className={cn(
            "min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-2 text-[15px] text-ink-2",
            className,
          )}
        >
          {children}
        </div>
        {footer ? (
          <footer className="flex flex-col-reverse gap-2 px-5 pb-5 pt-2 sm:flex-row sm:items-center sm:justify-end">
            {footer}
          </footer>
        ) : null}
      </div>
    </Modal>
  );
}

/**
 * "Are you sure?" It runs the action, says what went wrong, and closes when it
 * worked.
 */
export function ConfirmDialog({
  title,
  children,
  confirm,
  pending = "One moment",
  cancel = "Cancel",
  danger = true,
  wait = 3,
  onConfirm,
  onClose,
}: {
  title: string;
  children?: ReactNode;
  confirm: string;
  pending?: string;
  cancel?: string;
  danger?: boolean;
  /** Seconds before the button works, so nobody deletes things by reflex. */
  wait?: number;
  onConfirm: () => Result | Promise<Result>;
  onClose: () => void;
}) {
  const [left, setLeft] = useState(wait);
  const [run, state] = useAction(onConfirm, { onSuccess: onClose });
  useEffect(() => {
    if (left <= 0) return;
    const timer = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);
  return (
    <Dialog
      title={title}
      onClose={onClose}
      locked={state.pending}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={state.pending}>
            {cancel}
          </Button>
          <Button
            variant={danger ? "delete" : "primary"}
            className="min-w-28"
            pending={state.pending && pending}
            disabled={left > 0}
            onClick={() => run()}
          >
            {left > 0 ? `Wait ${left}` : confirm}
          </Button>
        </>
      }
    >
      {children}
      <Problem>{state.error}</Problem>
    </Dialog>
  );
}
