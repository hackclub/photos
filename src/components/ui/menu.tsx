"use client";

import { IconCheck, IconDots } from "@tabler/icons-react";
import Link from "next/link";
import {
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
  useId,
  useRef,
  useState,
} from "react";
import { useAnchored } from "@/hooks/use-anchored";
import { cn } from "@/lib/cn";

const ITEMS = "[role^=menuitem]:not(:disabled)";

/** Arrow keys walk through the rows. */
function walk(event: KeyboardEvent<HTMLElement>) {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step) return;
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>(ITEMS)];
  if (items.length === 0) return;
  event.preventDefault();
  const at = items.indexOf(document.activeElement as HTMLElement);
  const next = at < 0 && step < 0 ? items.length - 1 : at + step;
  items[(next + items.length) % items.length].focus();
}

/**
 * A button that opens something next to it. It's a native popover: pressing
 * outside or Escape closes it, and nothing can cut it off.
 */
export function Popover({
  label,
  trigger,
  buttonClassName,
  className,
  children,
}: {
  label: string;
  trigger: ReactNode;
  buttonClassName?: string;
  className?: string;
  children: ReactNode | ((close: () => void) => ReactNode);
}) {
  const id = useId();
  const anchorName = `--menu-${id.replace(/\W/g, "")}`;
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useAnchored(button, panel, open);
  const close = () => panel.current?.hidePopover();
  return (
    <>
      <button
        ref={button}
        type="button"
        popoverTarget={id}
        aria-label={label}
        title={label}
        aria-expanded={open}
        style={{ anchorName }}
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-full text-ink-2 transition-colors hover:bg-raised hover:text-ink aria-expanded:bg-raised aria-expanded:text-ink",
          buttonClassName,
        )}
      >
        {trigger}
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        role="menu"
        tabIndex={-1}
        aria-label={label}
        style={{ positionAnchor: anchorName }}
        onToggle={(event) => setOpen(event.newState === "open")}
        onKeyDown={walk}
        onClick={(event) => {
          event.stopPropagation();
          if ((event.target as Element).closest("a, [role=menuitem]")) close();
        }}
        className={cn(
          "popover menu animate-pop w-64 rounded-panel bg-raised p-2 shadow-[0_24px_60px_-8px_rgb(0_0_0/0.85)] [--from-tilt:3deg]",
          className,
        )}
      >
        {open
          ? typeof children === "function"
            ? children(close)
            : children
          : null}
      </div>
    </>
  );
}

const row =
  "flex w-full items-center gap-3 rounded-ctl px-3 py-2.5 text-left text-[15px] font-semibold text-ink hover:bg-hover disabled:opacity-40 [&>.tabler-icon]:size-[19px] [&>.tabler-icon]:text-ink-2";
const red = "text-danger hover:bg-accent/20 [&>.tabler-icon]:text-danger";

export function MenuItem({
  danger,
  className,
  ...props
}: ComponentProps<"button"> & { danger?: boolean }) {
  return (
    <button
      type="button"
      role="menuitem"
      className={cn(row, danger && red, className)}
      {...props}
    />
  );
}

export function MenuLink({ className, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link
      role="menuitem"
      prefetch={false}
      className={cn(row, className)}
      {...props}
    />
  );
}

/** One of a few. Picking it leaves the menu open. */
export function MenuOption({
  checked,
  children,
  ...props
}: ComponentProps<"button"> & { checked: boolean }) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={checked}
      className={cn(row, "justify-between py-2 font-medium")}
      {...props}
    >
      {children}
      {checked ? <IconCheck stroke={3} /> : null}
    </button>
  );
}

/** The three dots at the end of a row. */
export function RowMenu({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <Popover
      label={label}
      trigger={<IconDots size={18} stroke={2} />}
      buttonClassName="size-8"
      className="w-auto min-w-44 [&>*]:py-2 [&>*]:text-sm"
    >
      {children}
    </Popover>
  );
}
