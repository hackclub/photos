import { IconChevronDown, IconSearch } from "@tabler/icons-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

export const control =
  "h-12 w-full rounded-ctl border-2 border-transparent bg-raised px-3.5 text-base font-medium text-ink transition-colors placeholder:text-ink-3 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-accent sm:text-[15px]";

/** What went wrong, next to where it did. */
export function Problem({
  children,
  className,
}: {
  children?: ReactNode;
  className?: string;
}) {
  return children ? (
    <p
      role="alert"
      className={cn("mt-2 text-sm font-medium text-danger", className)}
    >
      {children}
    </p>
  ) : null;
}

/** A name on top of a control. It's a label, so nothing needs an id. */
export function Field({
  label,
  hint,
  error,
  optional,
  className,
  children,
}: {
  label: string;
  hint?: ReactNode;
  error?: ReactNode;
  optional?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={cn("block min-w-0", className)}>
      <span className="mb-1.5 flex items-baseline gap-1.5 text-[15px] font-bold text-ink">
        {label}
        {optional ? (
          <span className="text-[13px] font-medium text-ink-2">Optional</span>
        ) : null}
      </span>
      {children}
      {error ? (
        <Problem className="mt-1.5">{error}</Problem>
      ) : hint ? (
        <span className="mt-1.5 block text-[13px] text-ink-2">{hint}</span>
      ) : null}
    </label>
  );
}

export function Input({
  prefix,
  suffix,
  className,
  ...props
}: Omit<ComponentProps<"input">, "prefix"> & {
  prefix?: ReactNode;
  suffix?: ReactNode;
}) {
  if (!prefix && !suffix) {
    return <input className={cn(control, className)} {...props} />;
  }
  return (
    <span
      className={cn(
        control,
        "flex items-center transition-colors focus-within:bg-hover",
        className,
      )}
    >
      {prefix ? <span className="shrink-0 text-ink-3">{prefix}</span> : null}
      <input
        className="h-full min-w-0 flex-1 bg-transparent font-semibold text-ink placeholder:font-normal placeholder:text-ink-3"
        {...props}
      />
      {suffix ? (
        <span className="ml-1 shrink-0 text-ink-3">{suffix}</span>
      ) : null}
    </span>
  );
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      rows={3}
      className={cn(
        control,
        "h-auto resize-none py-2.5 [field-sizing:content] min-h-24 max-h-72",
        className,
      )}
      {...props}
    />
  );
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return (
    <span className={cn("relative block", className)}>
      <select className={cn(control, "appearance-none pr-9")} {...props} />
      <IconChevronDown
        size={16}
        stroke={2}
        aria-hidden="true"
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-3"
      />
    </span>
  );
}

export function SearchInput({
  label,
  busy,
  className,
  ...props
}: ComponentProps<"input"> & { label: string; busy?: ReactNode }) {
  return (
    <span className={cn("relative block min-w-0 flex-1", className)}>
      <IconSearch
        size={18}
        stroke={2.75}
        aria-hidden="true"
        className="absolute left-4 top-1/2 -translate-y-1/2 text-ink"
      />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        className="h-10 w-full rounded-full bg-raised pl-11 pr-4 text-[15px] font-medium text-ink placeholder:text-ink-2"
        {...props}
      />
      {busy ? (
        <span className="absolute inset-y-0 right-3 flex items-center">
          {busy}
        </span>
      ) : null}
    </span>
  );
}

export function Checkbox({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      type="checkbox"
      className={cn("size-4 shrink-0 accent-accent", className)}
      {...props}
    />
  );
}

/** A row you can flip. The knob squashes while you hold it. */
export function Switch({
  label,
  hint,
  onChange,
  ...props
}: Omit<ComponentProps<"input">, "onChange"> & {
  label: string;
  hint?: ReactNode;
  onChange?: (checked: boolean) => void;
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
        // biome-ignore lint/a11y/useAriaPropsForRole: a checkbox says that by itself
        role="switch"
        className="switch"
        onChange={onChange && ((event) => onChange(event.target.checked))}
        {...props}
      />
    </label>
  );
}

/** A few choices that each need a word of explanation. */
export function RadioCards<T extends string>({
  label,
  name,
  value,
  options,
  onChange,
}: {
  label: string;
  name: string;
  value: T;
  options: readonly { value: T; label: string; hint: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="grid gap-1.5 sm:grid-cols-3">
      <legend className="sr-only">{label}</legend>
      {options.map((option) => (
        <label
          key={option.value}
          className="flex cursor-pointer items-start gap-3 rounded-panel px-3.5 py-3 transition-[background-color,scale] duration-200 ease-snap hover:bg-surface has-checked:bg-raised jiggly:active:scale-[0.97]"
        >
          <input
            type="radio"
            name={name}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
            className="mt-0.5 size-4 shrink-0 appearance-none rounded-full border-2 border-line-strong checked:border-ink checked:bg-ink checked:shadow-[inset_0_0_0_2px_var(--color-raised)]"
          />
          <span className="min-w-0">
            <span className="block text-[15px] font-bold text-ink">
              {option.label}
            </span>
            <span className="block text-[13px] text-ink-2">{option.hint}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
