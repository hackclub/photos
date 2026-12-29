import { cn } from "@/lib/cn";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "ghost"
  | "danger"
  | "delete";
export type ButtonSize = "sm" | "md" | "lg";

/** Neutral, so no button outshines a photo. Red only ever means deleting. */
const variants: Record<ButtonVariant, string> = {
  primary: "bg-ink text-outline hover:bg-white",
  secondary: "bg-raised text-ink hover:bg-hover",
  ghost: "text-ink-2 hover:bg-raised hover:text-ink",
  danger: "bg-raised text-danger hover:bg-accent hover:text-white",
  /** The final "yes, delete" in a confirmation. */
  delete: "bg-accent text-white hover:bg-accent-hover",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-9 px-3.5 text-[13px]",
  md: "h-10 px-4 text-sm",
  lg: "h-13 px-7 text-base",
};

/** Just the icon on phones; pair with a `max-sm:sr-only` label. */
export const COMPACT = "max-sm:w-10 max-sm:px-0";

export function buttonClass(
  variant: ButtonVariant = "secondary",
  size: ButtonSize = "md",
  extra?: string,
) {
  return cn(
    "inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold",
    "transition-[transform,background-color,color,box-shadow] duration-200 ease-snap active:scale-[0.96] active:duration-75",
    "disabled:pointer-events-none disabled:opacity-50",
    sizes[size],
    variants[variant],
    extra,
  );
}
