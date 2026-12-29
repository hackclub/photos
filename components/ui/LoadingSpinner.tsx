"use client";

interface LoadingSpinnerProps {
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
  label?: string;
  center?: boolean;
}
const sizeClasses = {
  sm: 44,
  md: 80,
  lg: 120,
  xl: 176,
};
export default function LoadingSpinner({
  size = "md",
  className = "",
  label,
  center = false,
}: LoadingSpinnerProps) {
  const px = sizeClasses[size];
  const spinner = (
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
        height={Math.round((px * 444) / 796)}
        className={`inline-block shrink-0 object-contain ${className}`}
      />
      {label ? (
        <span className="text-sm font-semibold">{label}</span>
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
