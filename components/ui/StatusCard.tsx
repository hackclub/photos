import type { ReactNode } from "react";
import { BrandWordmark } from "@/components/ui/BrandWordmark";

/** Calm centered card used by sign-in, error and status pages. */
export function StatusCard({
  title,
  description,
  children,
  actions,
}: {
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-surface p-7 text-center">
        <BrandWordmark className="mx-auto mb-6 w-64" />
        <h1 className="text-lg font-semibold tracking-tight text-ink">
          {title}
        </h1>
        {description ? (
          <div className="mt-2 text-sm text-ink-2">{description}</div>
        ) : null}
        {children}
        {actions ? (
          <div className="mt-6 flex flex-col gap-2">{actions}</div>
        ) : null}
      </div>
    </div>
  );
}
