import type React from "react";

interface FormTextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  error?: string;
  helperText?: string;
  icon?: React.ReactNode;
}
export default function FormTextarea({
  label,
  error,
  helperText,
  icon,
  className = "",
  id,
  ...props
}: FormTextareaProps) {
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
      <textarea
        id={inputId}
        className={`min-h-24 w-full resize-none rounded-ctl border bg-canvas px-3 py-2 text-sm text-ink placeholder:text-ink-3 focus:border-line-strong ${error ? "border-red-500/60" : "border-line"} ${props.disabled ? "cursor-not-allowed opacity-50" : ""}`}
        {...props}
      />
      {error ? (
        <p className="mt-1.5 text-xs text-red-400">{error}</p>
      ) : helperText ? (
        <p className="mt-1.5 text-xs text-ink-3">{helperText}</p>
      ) : null}
    </div>
  );
}
