"use client";

import type { ReactNode } from "react";

/** A row you can flip. The knob squashes while you hold it. */
export function Switch({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="group flex cursor-pointer items-center justify-between gap-5 py-3 has-disabled:cursor-default">
      <span className="min-w-0">
        <span className="block text-[15px] font-semibold text-ink">
          {label}
        </span>
        {hint ? (
          <span className="mt-0.5 block text-sm text-ink-2">{hint}</span>
        ) : null}
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="switch"
      />
    </label>
  );
}
