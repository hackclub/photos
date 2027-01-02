"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

/** Two lines of text. The rest is there when you ask for it. */
export function Clamped({ children }: { children: string }) {
  const text = useRef<HTMLParagraphElement>(null);
  const [isLong, setIsLong] = useState(false);
  const [open, setOpen] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: other text, other height
  useLayoutEffect(() => {
    const node = text.current;
    if (!node || open) return;
    const measure = () => setIsLong(node.scrollHeight > node.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [children, open]);
  return (
    <>
      <p
        ref={text}
        className={cn("whitespace-pre-wrap", !open && "line-clamp-2")}
      >
        {children}
      </p>
      {isLong ? (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="-mx-2 px-2 py-1 font-semibold text-ink hover:underline"
        >
          {open ? "Less" : "More"}
        </button>
      ) : null}
    </>
  );
}
