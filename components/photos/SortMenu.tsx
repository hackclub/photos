"use client";

import {
  IconArrowDown,
  IconArrowUp,
  IconCheck,
  IconChevronDown,
} from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/kit";
import { SORT_LABELS, type SortKey } from "@/lib/search/filters";

export function SortMenu({
  sort,
  order,
  onChange,
}: {
  sort: SortKey;
  order: "desc" | "asc";
  onChange: (sort: SortKey, order: "desc" | "asc") => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", onEscape);
    return () => {
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("keydown", onEscape);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <Button size="sm" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="text-ink-3">Sort</span>
        {SORT_LABELS[sort]}
        {sort !== "likes" ? (
          order === "desc" ? (
            <IconArrowDown size={14} />
          ) : (
            <IconArrowUp size={14} />
          )
        ) : null}
        <IconChevronDown size={14} />
      </Button>
      {open ? (
        <div className="absolute right-0 top-9 z-40 w-56 rounded-panel border border-line-strong bg-raised py-1 shadow-xl">
          {(Object.keys(SORT_LABELS) as SortKey[]).map((key) => (
            <button
              type="button"
              key={key}
              onClick={() => onChange(key, "desc")}
              className="flex w-full items-center justify-between px-3 py-2 text-sm text-ink hover:bg-hover"
            >
              {SORT_LABELS[key]}
              {key === sort ? <IconCheck size={15} /> : null}
            </button>
          ))}
          {sort !== "likes" ? (
            <div className="mt-1 border-t border-line pt-1">
              {(["desc", "asc"] as const).map((direction) => (
                <button
                  type="button"
                  key={direction}
                  onClick={() => {
                    onChange(sort, direction);
                    setOpen(false);
                  }}
                  className="flex w-full items-center justify-between px-3 py-2 text-sm text-ink hover:bg-hover"
                >
                  {direction === "desc" ? "Newest first" : "Oldest first"}
                  {direction === order ? <IconCheck size={15} /> : null}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
