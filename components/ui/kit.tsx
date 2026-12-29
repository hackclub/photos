"use client";

import {
  type ButtonHTMLAttributes,
  type ReactNode,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useStretch } from "@/components/motion/useStretch";
import { cn } from "@/lib/cn";
import {
  type ButtonSize,
  type ButtonVariant,
  buttonClass,
} from "./button-class";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
};

export function Button({
  variant = "secondary",
  size = "md",
  className,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClass(variant, size, className)}
      {...props}
    />
  );
}

export function IconButton({
  label,
  className,
  children,
  active,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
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
        "transition-[transform,background-color,color] duration-200 ease-snap hover:bg-raised hover:text-ink motion-safe:active:scale-90 disabled:opacity-40",
        active && "bg-ink text-outline hover:bg-ink hover:text-outline",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

/** A pill with a cream thumb that runs to whichever option is picked. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
  className?: string;
}) {
  const index = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const thumb = useRef<HTMLSpanElement>(null);
  const [place, setPlace] = useState<{ x: number; w: number } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: labels set the width
  useLayoutEffect(() => {
    const option = thumb.current?.parentElement?.children[index + 1];
    if (option instanceof HTMLElement && option.offsetWidth) {
      setPlace({ x: option.offsetLeft, w: option.offsetWidth });
    }
  }, [index, options.length]);
  useStretch(thumb, place);
  return (
    <div
      className={cn(
        "relative inline-grid auto-cols-fr grid-flow-col rounded-full bg-raised p-1",
        className,
      )}
    >
      <span
        ref={thumb}
        aria-hidden="true"
        className="absolute inset-y-1 rounded-full bg-ink"
        style={
          place
            ? { left: place.x, width: place.w }
            : {
                left: `calc(0.25rem + (100% - 0.5rem) * ${index / options.length})`,
                width: `calc((100% - 0.5rem) / ${options.length})`,
              }
        }
      />
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          aria-pressed={value === option.value}
          className={cn(
            "relative h-8 whitespace-nowrap rounded-full px-4 text-[13px] font-bold transition-colors duration-150",
            value === option.value
              ? "text-outline"
              : "text-ink-2 hover:text-ink",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  back,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  back?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 pb-4 pt-3 sm:px-6">
      <div className="min-w-0">
        {back}
        <h1 className="lettering truncate py-1 text-[26px] leading-tight text-ink sm:text-[32px]">
          {title}
        </h1>
        {description ? (
          <p className="mt-1.5 max-w-2xl text-sm text-ink-2">{description}</p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </header>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="animate-rise mx-auto flex max-w-md flex-col items-center px-6 py-14 text-center">
      <p className="lettering text-2xl leading-tight text-ink">{title}</p>
      {description ? (
        <p className="mt-2 text-[15px] text-ink-2">{description}</p>
      ) : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
