import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-accent text-white hover:bg-accent-hover",
  secondary:
    "bg-raised text-ink hover:bg-hover border border-line hover:border-line-strong",
  ghost: "text-ink-2 hover:bg-raised hover:text-ink",
  danger: "bg-raised text-red-400 hover:bg-red-500/10 border border-line",
};

export function buttonClass(
  variant: ButtonVariant = "secondary",
  size: ButtonSize = "md",
  extra?: string,
) {
  return cn(
    "inline-flex shrink-0 items-center justify-center gap-2 rounded-ctl font-medium",
    "transition-colors duration-150 disabled:pointer-events-none disabled:opacity-50",
    size === "sm" ? "h-8 px-3 text-[13px]" : "h-9 px-3.5 text-sm",
    variants[variant],
    extra,
  );
}
