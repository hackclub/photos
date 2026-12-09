"use client";

interface LoadingSpinnerProps {
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
  label?: string;
  center?: boolean;
}
const sizeClasses = {
  sm: 32,
  md: 56,
  lg: 80,
  xl: 112,
};
export default function LoadingSpinner({
  size = "md",
  className = "",
  label,
  center = false,
}: LoadingSpinnerProps) {
  const px = sizeClasses[size];
  const spinner = (
    // biome-ignore lint/a11y/useSemanticElements: inline status must remain valid inside buttons and labels.
    <span
      role="status"
      aria-live="polite"
      className={
        center
          ? "flex shrink-0 flex-col items-center justify-center gap-2"
          : "inline-flex shrink-0 items-center gap-2"
      }
    >
      <img
        src="/heidi-run-optimized.gif"
        alt=""
        aria-hidden="true"
        width={px}
        height={px}
        className={`inline-block shrink-0 object-contain ${className}`}
      />
      {label ? (
        <span className="text-sm text-ink-2">{label}</span>
      ) : (
        <span className="sr-only">Loading</span>
      )}
    </span>
  );
  if (center) {
    return (
      <div className="flex h-full w-full items-center justify-center">
        {spinner}
      </div>
    );
  }
  return spinner;
}
