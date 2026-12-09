"use client";

import { IconDots } from "@tabler/icons-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

export type RowMenuItem =
  | { label: string; href: string; danger?: boolean; hidden?: boolean }
  | {
      label: string;
      onSelect: () => void;
      danger?: boolean;
      hidden?: boolean;
      disabled?: boolean;
    };

/**
 * Overflow menu for table rows. Positioned with `fixed` so it is never
 * clipped by a scrolling table container.
 */
export function RowMenu({
  items,
  label = "Actions",
}: {
  items: RowMenuItem[];
  label?: string;
}) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const open = pos !== null;
  const visible = items.filter((item) => !item.hidden);

  useEffect(() => {
    if (!open) return;
    const close = () => setPos(null);
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        menuRef.current?.contains(target) ||
        buttonRef.current?.contains(target)
      )
        return;
      close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  if (visible.length === 0) return null;

  const toggle = () => {
    if (open) {
      setPos(null);
      return;
    }
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    setPos({ top: rect.bottom + 4, right: window.innerWidth - rect.right });
  };

  const itemClass = (danger?: boolean) =>
    cn(
      "flex w-full items-center rounded-[8px] px-2.5 py-1.5 text-left text-sm transition-colors disabled:opacity-40",
      danger
        ? "text-red-400 hover:bg-red-500/10"
        : "text-ink-2 hover:bg-hover hover:text-ink",
    );

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggle}
        className={cn(
          "inline-flex size-8 items-center justify-center rounded-full text-ink-2 transition-colors hover:bg-raised hover:text-ink",
          open && "bg-raised text-ink",
        )}
      >
        <IconDots size={18} stroke={1.75} />
      </button>
      {pos ? (
        <div
          ref={menuRef}
          role="menu"
          style={{ top: pos.top, right: pos.right }}
          className="fixed z-50 min-w-40 rounded-ctl border border-line-strong bg-raised p-1 shadow-xl shadow-black/40"
        >
          {visible.map((item) =>
            "href" in item ? (
              <Link
                key={item.label}
                role="menuitem"
                prefetch={false}
                href={item.href}
                onClick={() => setPos(null)}
                className={itemClass(item.danger)}
              >
                {item.label}
              </Link>
            ) : (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={() => {
                  setPos(null);
                  item.onSelect();
                }}
                className={itemClass(item.danger)}
              >
                {item.label}
              </button>
            ),
          )}
        </div>
      ) : null}
    </>
  );
}
