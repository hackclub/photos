import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Spinner } from "./spinner";

/** Neutral, so no button outshines a photo. Red only ever means deleting. */
const VARIANTS = {
  primary: "bg-ink text-outline hover:bg-white",
  secondary: "bg-raised text-ink hover:bg-hover",
  ghost: "text-ink-2 hover:bg-raised hover:text-ink",
  danger: "bg-raised text-danger hover:bg-accent hover:text-white",
  /** The final "yes, delete" in a confirmation. */
  delete: "bg-accent text-white hover:bg-accent-hover",
};

const SIZES = {
  sm: "h-9 px-3.5 text-[13px]",
  md: "h-10 px-4 text-sm",
  lg: "h-13 px-7 text-base",
};

type Look = { variant?: keyof typeof VARIANTS; size?: keyof typeof SIZES };

/** Just the icon on phones; pair with a `max-sm:sr-only` label. */
export const COMPACT = "max-sm:w-10 max-sm:px-0";

const look = ({ variant = "secondary", size = "md" }: Look, extra?: string) =>
  cn(
    "inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold",
    "transition-[transform,background-color,color,box-shadow] duration-200 ease-snap active:scale-[0.96] active:duration-75",
    "disabled:pointer-events-none disabled:opacity-50",
    SIZES[size],
    VARIANTS[variant],
    extra,
  );

export function Button({
  variant,
  size,
  pending,
  disabled,
  className,
  type = "button",
  children,
  ...props
}: ComponentProps<"button"> &
  Look & {
    /** What's happening right now. Takes the label's place, with Heidi. */
    pending?: string | false | null;
  }) {
  return (
    <button
      type={type}
      disabled={disabled || Boolean(pending)}
      className={look({ variant, size }, className)}
      {...props}
    >
      {pending ? <Spinner size="sm" label={pending} /> : children}
    </button>
  );
}

export function ButtonLink({
  variant,
  size,
  className,
  ...props
}: ComponentProps<typeof Link> & Look) {
  return (
    <Link
      prefetch={false}
      className={look({ variant, size }, className)}
      {...props}
    />
  );
}

/** For files and API routes, which the router must not load by itself. */
export function ButtonAnchor({
  variant,
  size,
  className,
  ...props
}: ComponentProps<"a"> & Look) {
  return <a className={look({ variant, size }, className)} {...props} />;
}

export function IconButton({
  label,
  active,
  className,
  ...props
}: ComponentProps<"button"> & {
  label: string;
  active?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex size-10 shrink-0 items-center justify-center rounded-full text-ink-2",
        "transition-[transform,background-color,color] duration-200 ease-snap hover:bg-raised hover:text-ink jiggly:active:scale-90 disabled:opacity-40",
        active && "bg-ink text-outline hover:bg-ink hover:text-outline",
        className,
      )}
      {...props}
    />
  );
}
