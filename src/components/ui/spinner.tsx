"use client";

import { cn } from "@/lib/cn";
import { Heidi } from "./heidi";

const WIDTHS = { sm: 44, md: 80, lg: 120, xl: 176 };

/** Heidi runs while you wait. */
export function Spinner({
  size = "md",
  label,
  className,
}: {
  size?: keyof typeof WIDTHS;
  label?: string;
  className?: string;
}) {
  const width = WIDTHS[size];
  return (
    <span
      role="status"
      className={cn("inline-flex shrink-0 items-center gap-2", className)}
    >
      <Heidi
        width={width}
        height={Math.round((width * 444) / 796)}
        className="shrink-0 object-contain"
      />
      <span className={label ? "text-sm font-semibold" : "sr-only"}>
        {label ?? "Loading"}
      </span>
    </span>
  );
}
