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
        className="mb-1.5 flex items-center gap-2 text-[15px] font-bold text-ink"
      >
        {icon}
        {label}
      </label>
      <textarea
        id={inputId}
        className={`min-h-24 w-full resize-none rounded-ctl border-2 bg-raised px-3.5 py-3 text-base font-medium text-ink transition-colors [field-sizing:content] placeholder:text-ink-3 sm:text-[15px] ${error ? "border-accent" : "border-transparent"} ${props.disabled ? "cursor-not-allowed opacity-50" : ""}`}
        {...props}
      />
      {error ? (
        <p className="mt-1.5 text-xs text-danger">{error}</p>
      ) : helperText ? (
        <p className="mt-1.5 text-[13px] text-ink-2">{helperText}</p>
      ) : null}
    </div>
  );
}
