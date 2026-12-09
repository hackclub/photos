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
        className="mb-1.5 flex items-center gap-2 text-[13px] font-medium text-ink-2"
      >
        {icon}
        {label}
        {props.required && <span className="text-red-400">*</span>}
      </label>
      <div className={prefix ? "flex" : undefined}>
        {prefix && (
          <span
            className={`flex h-9 items-center rounded-l-ctl border border-r-0 bg-surface px-3 text-sm text-ink-3 ${error ? "border-red-500/60" : "border-line"}`}
          >
            {prefix}
          </span>
        )}
        <input
          id={inputId}
          className={`h-9 w-full border bg-canvas px-3 text-sm text-ink placeholder:text-ink-3 focus:border-line-strong ${prefix ? "rounded-r-ctl" : "rounded-ctl"} ${error ? "border-red-500/60" : "border-line"} ${props.disabled ? "cursor-not-allowed opacity-50" : ""}`}
          {...props}
        />
      </div>
      {error ? (
        <p className="mt-1.5 text-xs text-red-400">{error}</p>
      ) : helperText ? (
        <p className="mt-1.5 text-xs text-ink-3">{helperText}</p>
      ) : null}
    </div>
  );
}
