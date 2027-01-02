"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Checkbox } from "./field";
import { EmptyState } from "./page";

export type Column<T> = {
  label: string;
  cell: (row: T) => ReactNode;
  /** Widths, alignment, and from which screen size it shows. */
  className?: string;
};

export type Selection = {
  ids: ReadonlySet<string>;
  onChange: (ids: ReadonlySet<string>) => void;
};

/**
 * Every list in the admin area. The first column takes the room that's left
 * and cuts off long names.
 */
export function Table<T extends { id: string }>({
  rows,
  columns,
  menu,
  selection,
  onRow,
  sticky = true,
  empty,
  footer,
  className,
}: {
  rows: readonly T[];
  columns: readonly Column<T>[];
  /** What you can do with a row, at its end. */
  menu?: (row: T) => ReactNode;
  selection?: Selection;
  onRow?: (row: T) => void;
  sticky?: boolean;
  empty: { title: string; description?: string; action?: ReactNode };
  footer?: ReactNode;
  className?: string;
}) {
  if (rows.length === 0) {
    return (
      <div className="rounded-panel bg-surface">
        <EmptyState {...empty} />
      </div>
    );
  }
  const all = rows.every((row) => selection?.ids.has(row.id));
  const toggle = (id: string) => {
    const next = new Set(selection?.ids);
    if (!next.delete(id)) next.add(id);
    selection?.onChange(next);
  };
  const cell = "px-2 first:pl-4 last:pr-4";
  return (
    <div className={cn("rounded-panel bg-surface text-sm", className)}>
      <table className="w-full border-separate border-spacing-0 text-left">
        <thead
          className={cn(
            "text-[13px] text-ink-2 [&_th]:border-b [&_th]:border-line [&_th]:bg-canvas [&_th]:py-2 [&_th]:font-normal",
            sticky && "sticky top-11 z-10",
          )}
        >
          <tr>
            {selection ? (
              <th className={cn(cell, "w-10")}>
                <Checkbox
                  aria-label="Select all"
                  checked={all}
                  onChange={() =>
                    selection.onChange(
                      new Set(all ? [] : rows.map((row) => row.id)),
                    )
                  }
                />
              </th>
            ) : null}
            {columns.map((column, index) => (
              <th
                key={column.label}
                className={cn(cell, index === 0 && "w-full", column.className)}
              >
                {column.label}
              </th>
            ))}
            {menu ? (
              <th className={cn(cell, "w-12")}>
                <span className="sr-only">Actions</span>
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody className="[&>tr+tr>td]:border-t [&>tr+tr>td]:border-line">
          {rows.map((row) => (
            <tr
              key={row.id}
              onClick={onRow && (() => onRow(row))}
              className={cn(
                "transition-colors hover:bg-raised/40",
                onRow && "cursor-pointer",
              )}
            >
              {selection ? (
                <td className={cn(cell, "py-2.5")}>
                  <Checkbox
                    aria-label="Select this one"
                    checked={selection.ids.has(row.id)}
                    onChange={() => toggle(row.id)}
                  />
                </td>
              ) : null}
              {columns.map((column, index) => (
                <td
                  key={column.label}
                  className={cn(
                    cell,
                    "py-2.5 text-ink-2",
                    // With no width of its own, a cell can cut off its text.
                    index === 0 && "w-full max-w-0 text-ink",
                    column.className,
                  )}
                >
                  {column.cell(row)}
                </td>
              ))}
              {menu ? (
                <td className={cn(cell, "py-1.5")}>{menu(row)}</td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
      {footer ? (
        <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 text-[13px] text-ink-2">
          {footer}
        </div>
      ) : null}
    </div>
  );
}

/** A thin bar for how much of something is used. */
export function Meter({
  value,
  className,
  alarm = false,
}: {
  /** From 0 to 1. */
  value: number;
  className?: string;
  alarm?: boolean;
}) {
  return (
    <span
      className={cn(
        "block h-1 overflow-hidden rounded-full bg-raised",
        className,
      )}
    >
      <span
        className={cn("block h-full", alarm ? "bg-accent" : "bg-ink-2")}
        style={{ width: `${Math.min(1, Math.max(0, value || 0)) * 100}%` }}
      />
    </span>
  );
}
