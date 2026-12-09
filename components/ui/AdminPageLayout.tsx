import { IconSearch } from "@tabler/icons-react";
import type * as React from "react";
import { cn } from "@/lib/cn";

interface AdminPageHeaderProps {
  title: string;
  description?: string;
  children?: React.ReactNode;
  className?: string;
}
export function AdminPageHeader({
  title,
  description,
  children,
  className,
}: AdminPageHeaderProps) {
  return (
    <header
      className={cn(
        "flex flex-wrap items-end justify-between gap-x-6 gap-y-3 px-4 pb-4 pt-6 sm:px-6",
        className,
      )}
    >
      <div className="min-w-0">
        <h1 className="truncate text-2xl font-semibold tracking-tight text-ink">
          {title}
        </h1>
        {description ? (
          <p className="mt-1 max-w-2xl text-sm text-ink-2">{description}</p>
        ) : null}
      </div>
      {children ? (
        <div className="flex flex-wrap items-center gap-2">{children}</div>
      ) : null}
    </header>
  );
}

export function AdminPageContent({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={cn("px-4 pb-8 sm:px-6", className)}>{children}</div>;
}

export function AdminToolbar({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "mb-4 flex flex-col justify-between gap-3 md:flex-row md:items-center",
        className,
      )}
    >
      {children}
    </div>
  );
}

interface AdminSearchProps extends React.InputHTMLAttributes<HTMLInputElement> {
  className?: string;
  children?: React.ReactNode;
}
export function AdminSearch({
  className,
  children,
  ...props
}: AdminSearchProps) {
  return (
    <div className={cn("relative min-w-0 flex-1", className)}>
      <IconSearch
        size={16}
        stroke={1.75}
        className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3"
      />
      <input
        type="text"
        className="h-9 w-full rounded-ctl border border-line bg-canvas pl-9 pr-3 text-sm text-ink placeholder:text-ink-3 focus:border-line-strong focus:outline-none"
        {...props}
      />
      {children}
    </div>
  );
}
