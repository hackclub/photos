"use client";

import { IconCheck, IconChevronDown } from "@tabler/icons-react";
import {
  type ReactNode,
  type SelectHTMLAttributes,
  useEffect,
  useId,
  useState,
} from "react";
import { GrowingText } from "@/components/ui/GrowingText";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { cn } from "@/lib/cn";
import { APP_URL } from "@/lib/constants";
import { slugify, slugTyping } from "@/lib/slug";

/** Shared control styling for every admin form. */
export const inputClass =
  "h-12 w-full rounded-ctl border-2 border-transparent bg-raised px-3.5 text-base font-medium sm:text-[15px] text-ink placeholder:text-ink-3 transition-colors disabled:cursor-not-allowed disabled:opacity-50";

/** Centered single column used by every create/edit page. */
export function FormPage({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn("mx-auto w-full max-w-2xl px-4 pt-5 sm:px-6", className)}
    >
      {children}
    </div>
  );
}

/** A group of related fields under a heading. */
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
    <section className="py-5 first:pt-2">
      <div className="mb-4">
        <h2 className="lettering text-2xl leading-tight text-ink">{title}</h2>
        {description ? (
          <p className="mt-0.5 text-[13px] text-ink-2">{description}</p>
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
        className="mb-1.5 flex items-baseline gap-1.5 text-[15px] font-bold text-ink"
      >
        {label}
        {optional ? (
          <span className="text-[13px] font-medium text-ink-2">Optional</span>
        ) : null}
      </label>
      {children}
      {error ? (
        <p className="mt-1.5 text-xs text-danger">{error}</p>
      ) : hint ? (
        <p className="mt-1.5 text-[13px] text-ink-2">{hint}</p>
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
        <p className="text-[15px] font-bold text-ink">{label}</p>
        {description ? (
          <p className="mt-0.5 text-[13px] text-ink-2">{description}</p>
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
          "relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200 disabled:opacity-50",
          checked ? "bg-hc-green" : "bg-hover",
        )}
      >
        <span
          className={cn(
            "absolute left-1 top-1 size-5 rounded-full bg-ink transition-transform duration-500 ease-spring",
            checked && "translate-x-5",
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
      hint: "Anyone can see it.",
    },
    {
      value: "unlisted",
      label: "Unlisted",
      hint: "Only people with the link.",
    },
    {
      value: "auth_required",
      label: "Members only",
      hint: "You have to be signed in.",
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
      className="grid gap-1.5 sm:grid-cols-3"
    >
      {VISIBILITY_OPTIONS.map((option) => {
        const selected = option.value === value;
        return (
          <label
            key={option.value}
            className={cn(
              "flex w-full cursor-pointer items-start gap-3 rounded-panel px-3.5 py-3 text-left transition-[background-color,scale] duration-200 ease-snap motion-safe:active:scale-[0.97]",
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
                "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border-2",
                selected ? "border-ink" : "border-line-strong",
              )}
            >
              {selected ? (
                <span className="size-2 rounded-full bg-ink" />
              ) : null}
            </span>
            <span className="min-w-0">
              <span className="block text-[15px] font-bold text-ink">
                {option.label}
              </span>
              <span className="block text-[13px] text-ink-2">
                {option.hint}
              </span>
            </span>
          </label>
        );
      })}
    </div>
  );
}

const SLUG_PATTERN = /^[a-z0-9-]+$/;

/** Slug input with a fixed route prefix and optional live availability check. */
export function SlugField({
  prefix,
  value,
  onChange,
  error,
  currentSlug,
  check,
}: {
  prefix: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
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

  const problem =
    error ||
    (status === "taken" ? "Another one already uses that." : undefined);

  return (
    <div>
      <label htmlFor="slug" className="mb-1.5 block text-sm font-bold">
        Link
      </label>
      <div className="flex h-12 items-center rounded-ctl bg-raised pl-4 pr-3 text-base transition-colors focus-within:bg-hover sm:text-[15px]">
        <span className="shrink-0 text-ink-3">
          <span className="max-sm:hidden">
            {APP_URL.replace(/^https?:\/\//, "")}
          </span>
          {prefix}
        </span>
        <input
          id="slug"
          name="slug"
          aria-invalid={Boolean(problem)}
          value={value}
          placeholder="its-name"
          onChange={(e) => onChange(slugTyping(e.target.value))}
          onBlur={() => onChange(slugify(value))}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          className="h-full min-w-0 flex-1 bg-transparent font-semibold text-ink placeholder:font-normal placeholder:text-ink-3"
        />
        <span className="ml-2 flex size-5 shrink-0 items-center">
          {status === "checking" ? (
            <LoadingSpinner size="sm" />
          ) : status === "available" ? (
            <IconCheck size={18} stroke={3} className="text-hc-green" />
          ) : null}
        </span>
      </div>
      {problem ? (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      ) : currentSlug && value !== currentSlug ? (
        <p className="text-sm text-ink-2">Old links will stop working.</p>
      ) : null}
    </div>
  );
}

/** The name and description, written the way the page will show them. */
export function TitleFields({
  name,
  description,
  placeholder,
  error,
  onName,
  onDescription,
  children,
}: {
  name: string;
  description: string;
  placeholder: string;
  error?: string;
  onName: (value: string) => void;
  onDescription: (value: string) => void;
  /** Goes between the two. */
  children?: ReactNode;
}) {
  return (
    <div>
      <GrowingText
        name="name"
        aria-label="Name"
        aria-invalid={Boolean(error)}
        value={name}
        placeholder={placeholder}
        // biome-ignore lint/a11y/noAutofocus: a new one starts with its name
        autoFocus={!name}
        maxLength={120}
        onChange={(e) => onName(e.target.value.replace(/\n/g, ""))}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.preventDefault();
        }}
        className="lettering block w-full resize-none bg-transparent pb-1 text-[2.5rem] leading-[1.2] text-ink placeholder:text-ink-3 sm:text-6xl"
      />
      {error ? (
        <p role="alert" className="mt-1 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {children}
      <GrowingText
        name="description"
        aria-label="Description"
        value={description}
        placeholder="Say something about it"
        onChange={(e) => onDescription(e.target.value)}
        className="mt-2 block min-h-12 w-full resize-none bg-transparent py-2 text-base text-ink placeholder:text-ink-3 "
      />
    </div>
  );
}

/** Sticky save bar pinned to the bottom of the scroll area. */
export function StickyFooter({ children }: { children: ReactNode }) {
  return (
    <div className="save-bar sticky bottom-0 z-10 -mx-4 mt-6 bg-canvas px-4 pb-[max(0.75rem,var(--safe-bottom))] pt-3 sm:-mx-6 sm:px-6">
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
    <section className="mt-6 rounded-panel bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="lettering text-xl leading-tight text-danger">
            {title}
          </h2>
          <p className="mt-0.5 text-[13px] text-ink-2">{description}</p>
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
    <header className="pb-3 pt-3">
      <h1 className="truncate lettering text-[28px] leading-tight text-ink">
        {title}
      </h1>
      {description ? (
        <p className="mt-1 text-sm text-ink-2">{description}</p>
      ) : null}
    </header>
  );
}
