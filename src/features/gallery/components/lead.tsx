"use client";

import { IconArrowLeft, IconLock } from "@tabler/icons-react";
import { type ReactNode, useRef } from "react";
import { Letters } from "@/components/motion/letters";
import { useFlights, useTable } from "@/components/motion/use-flights";
import { IntentLink } from "@/components/layout/intent-link";

/** A page's name, facts and buttons in as little height as they need. */
export function Lead({
  title,
  self,
  back,
  banner,
  locked,
  avatar,
  meta,
  description,
  actions,
  children,
}: {
  title: string;
  /** This page's own path, so its name can fly in from the card. */
  self?: string;
  back?: { href: string; label: string };
  /** The album's or folder's banner image. */
  banner?: string | null;
  locked?: boolean;
  avatar?: ReactNode;
  meta?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  useFlights(ref);
  useTable(ref, 0);
  return (
    <header ref={ref} className="relative px-2 pb-1 pt-1.5 sm:px-3">
      {banner ? (
        // Same key as the banner on the album's card, so it flies up here.
        <div
          data-arrive="banner"
          data-fly={self ? `photo:${self}` : undefined}
          className="banner-photo -mx-1 mb-2 w-[calc(100%+0.5rem)] overflow-hidden rounded-xl bg-raised"
        >
          <img
            src={banner}
            alt=""
            fetchPriority="high"
            className="size-full object-cover"
          />
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-80 items-center gap-3">
          {back ? (
            <IntentLink
              href={back.href}
              title={back.label}
              aria-label={`Back to ${back.label}`}
              className="-ml-2 flex size-10 shrink-0 items-center justify-center rounded-full text-ink-2 transition-colors hover:bg-raised hover:text-ink"
            >
              <IconArrowLeft size={22} stroke={2.5} />
            </IntentLink>
          ) : null}
          {avatar}
          <div className="min-w-0">
            <h1 className="lettering text-balance text-[26px] leading-tight text-ink [overflow-wrap:anywhere] sm:text-[32px]">
              <span
                data-fly={self ? `name:${self}` : undefined}
                className="inline-block"
              >
                <Letters>{title}</Letters>
              </span>
            </h1>
            {meta || locked ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-medium text-ink-2">
                {locked ? (
                  <span className="inline-flex items-center gap-1">
                    <IconLock size={15} stroke={2.5} aria-hidden="true" />
                    Not public
                  </span>
                ) : null}
                {meta}
              </div>
            ) : null}
          </div>
        </div>
        {actions ? (
          <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
            {actions}
          </div>
        ) : null}
      </div>
      {description ? (
        <div className="mt-1.5 max-w-3xl text-pretty text-sm text-ink-2">
          {description}
        </div>
      ) : null}
      {children}
    </header>
  );
}
