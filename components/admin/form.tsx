"use client";

import { IconCheck, IconChevronDown } from "@tabler/icons-react";
import {
  type ReactNode,
  type SelectHTMLAttributes,
  useEffect,
  useId,
  useState,
} from "react";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { cn } from "@/lib/cn";

/** Shared control styling for every admin form. */
export const inputClass =
  "h-9 w-full rounded-ctl border border-line bg-canvas px-3 text-sm text-ink placeholder:text-ink-3 transition-colors focus:border-line-strong disabled:cursor-not-allowed disabled:opacity-50";

/** Centered single column used by every create/edit page. */
export function FormPage({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mx-auto w-full max-w-2xl px-4 sm:px-6", className)}>
      {children}
    </div>
  );
}

/** A group of related fields: small label + description, hairline above. */
export function FormSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="border-t border-line py-6 first:border-t-0 first:pt-2">
      <div className="mb-4">
        <h2 className="text-sm font-medium text-ink">{title}</h2>
        {description ? (
          <p className="mt-0.5 text-xs text-ink-3">{description}</p>
        ) : null}
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  optional,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: ReactNode;
  error?: string;
  optional?: boolean;
  children: ReactNode;
}) {
  return (
    <div>
      <label
        htmlFor={htmlFor}
        className="mb-1.5 flex items-baseline gap-1.5 text-[13px] font-medium text-ink-2"
      >
        {label}
        {optional ? (
          <span className="text-xs font-normal text-ink-3">Optional</span>
        ) : null}
      </label>
      {children}
      {error ? (
        <p className="mt-1.5 text-xs text-red-400">{error}</p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-ink-3">{hint}</p>
      ) : null}
    </div>
  );
}

/** Native select with the native chrome removed and a chevron instead. */
export function SelectField({
  className,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative">
      <select
        className={cn(inputClass, "appearance-none pr-9", className)}
        {...props}
      >
        {children}
      </select>
      <IconChevronDown
        size={16}
        stroke={1.75}
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-3"
      />
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-6">
      <div className="min-w-0">
        <p className="text-sm text-ink">{label}</p>
        {description ? (
          <p className="mt-0.5 text-xs text-ink-3">{description}</p>
        ) : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 h-5 w-9 shrink-0 rounded-full border transition-colors disabled:opacity-50",
          checked ? "border-ink bg-ink" : "border-line-strong bg-raised",
        )}
      >
        <span
          className={cn(
            "absolute top-1/2 size-3.5 -translate-y-1/2 rounded-full transition-all",
            checked ? "left-[18px] bg-canvas" : "left-0.5 bg-ink-3",
          )}
        />
      </button>
    </div>
  );
}

export type Visibility = "public" | "unlisted" | "auth_required";

const VISIBILITY_OPTIONS: { value: Visibility; label: string; hint: string }[] =
  [
    {
      value: "public",
      label: "Public",
      hint: "Anyone can view, including people who are not signed in.",
    },
    {
      value: "unlisted",
      label: "Unlisted",
      hint: "Hidden from listings. Anyone with the link can view.",
    },
    {
      value: "auth_required",
      label: "Members only",
      hint: "Only signed-in members can view.",
    },
  ];

export function VisibilityPicker({
  value,
  onChange,
}: {
  value: Visibility;
  onChange: (value: Visibility) => void;
}) {
  const groupName = useId();
  return (
    <div
      role="radiogroup"
      aria-label="Visibility"
      className="divide-y divide-line overflow-hidden rounded-ctl border border-line"
    >
      {VISIBILITY_OPTIONS.map((option) => {
        const selected = option.value === value;
        return (
          <label
            key={option.value}
            className={cn(
              "flex w-full cursor-pointer items-start gap-3 px-3.5 py-2.5 text-left transition-colors",
              selected ? "bg-raised" : "hover:bg-surface",
            )}
          >
            <input
              type="radio"
              name={groupName}
              value={option.value}
              checked={selected}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            <span
              className={cn(
                "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border",
                selected ? "border-ink" : "border-line-strong",
              )}
            >
              {selected ? (
                <span className="size-2 rounded-full bg-ink" />
              ) : null}
            </span>
            <span className="min-w-0">
              <span className="block text-sm text-ink">{option.label}</span>
              <span className="block text-xs text-ink-3">{option.hint}</span>
            </span>
          </label>
        );
      })}
    </div>
  );
}

const SLUG_PATTERN = /^[a-z0-9-]+$/;

export function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/** Slug input with a fixed route prefix and optional live availability check. */
export function SlugField({
  prefix,
  value,
  onChange,
  error,
  hint,
  currentSlug,
  check,
}: {
  prefix: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: ReactNode;
  /** The slug already saved for this record; always counts as available. */
  currentSlug?: string;
  check?: (slug: string) => Promise<{ available: boolean }>;
}) {
  const [status, setStatus] = useState<
    "idle" | "checking" | "available" | "taken"
  >("idle");

  useEffect(() => {
    if (!check || !value || !SLUG_PATTERN.test(value)) {
      setStatus("idle");
      return;
    }
    if (currentSlug && value === currentSlug) {
      setStatus("idle");
      return;
    }
    let cancelled = false;
    setStatus("checking");
    const timer = setTimeout(async () => {
      try {
        const result = await check(value);
        if (!cancelled) setStatus(result.available ? "available" : "taken");
      } catch {
        if (!cancelled) setStatus("idle");
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [value, check, currentSlug]);

  const message =
    error || (status === "taken" ? "This slug is already taken." : undefined);

  return (
    <Field label="URL slug" htmlFor="slug" error={message} hint={hint}>
      <div className="relative flex">
        <span className="flex h-9 items-center rounded-l-ctl border border-r-0 border-line bg-surface px-3 text-sm text-ink-3">
          {prefix}
        </span>
        <input
          id="slug"
          name="slug"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required
          autoComplete="off"
          spellCheck={false}
          className={cn(
            inputClass,
            "rounded-l-none pr-9 font-mono",
            message && "border-red-500/60",
          )}
        />
        <span className="absolute right-3 top-1/2 -translate-y-1/2">
          {status === "checking" ? (
            <LoadingSpinner size="sm" />
          ) : status === "available" ? (
            <IconCheck size={16} stroke={2} className="text-green-400" />
          ) : null}
        </span>
      </div>
    </Field>
  );
}

/** Sticky save bar pinned to the bottom of the scroll area. */
export function StickyFooter({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-4 mt-6 border-t border-line bg-canvas px-4 py-3 sm:-mx-6 sm:px-6">
      <div className="flex items-center justify-end gap-2">{children}</div>
    </div>
  );
}

export function DangerZone({
  title,
  description,
  action,
}: {
  title: string;
  description: ReactNode;
  action: ReactNode;
}) {
  return (
    <section className="mt-6 rounded-panel border border-red-500/25 p-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-sm font-medium text-red-400">{title}</h2>
          <p className="mt-0.5 text-xs text-ink-3">{description}</p>
        </div>
        {action}
      </div>
    </section>
  );
}

export function FormHeader({
  title,
  description,
}: {
  title: string;
  description?: ReactNode;
}) {
  return (
    <header className="pb-4 pt-6">
      <h1 className="truncate text-2xl font-semibold tracking-tight text-ink">
        {title}
      </h1>
      {description ? (
        <p className="mt-1 text-sm text-ink-2">{description}</p>
      ) : null}
    </header>
  );
}
