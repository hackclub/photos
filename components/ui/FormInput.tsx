import type React from "react";

interface FormInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  helperText?: string;
  icon?: React.ReactNode;
  prefix?: string;
}
export default function FormInput({
  label,
  error,
  helperText,
  icon,
  prefix,
  className = "",
  id,
  ...props
}: FormInputProps) {
  const inputId = id || props.name;
  return (
    <div className={className}>
      <label
        htmlFor={inputId}
        className="mb-1.5 flex items-center gap-2 text-[15px] font-bold text-ink"
      >
        {icon}
        {label}
      </label>
      <div className={prefix ? "flex" : undefined}>
        {prefix && (
          <span
            className={`flex h-12 items-center rounded-l-ctl bg-hover px-3 text-sm text-ink-2`}
          >
            {prefix}
          </span>
        )}
        <input
          id={inputId}
          className={`h-12 w-full border-2 bg-raised px-3.5 text-base font-medium text-ink transition-colors placeholder:text-ink-3 sm:text-[15px] ${prefix ? "rounded-r-ctl" : "rounded-ctl"} ${error ? "border-accent" : "border-transparent"} ${props.disabled ? "cursor-not-allowed opacity-50" : ""}`}
          {...props}
        />
      </div>
      {error ? (
        <p className="mt-1.5 text-xs text-danger">{error}</p>
      ) : helperText ? (
        <p className="mt-1.5 text-[13px] text-ink-2">{helperText}</p>
      ) : null}
    </div>
  );
}
