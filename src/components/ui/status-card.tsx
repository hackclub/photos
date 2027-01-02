import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { BrandWordmark } from "./brand-wordmark";
import { ButtonLink } from "./button";
import { Heidi } from "./heidi";

const ART = {
  lost: {
    src: "/lost.webp",
    width: 416,
    height: 439,
    className: "w-44 sm:w-52",
  },
  heidi: null,
  none: null,
};

/** Sign-in, error and status pages. */
export function StatusCard({
  title,
  description,
  children,
  actions,
  art = "none",
}: {
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  art?: keyof typeof ART;
}) {
  const picture = ART[art];
  return (
    <div className="flex min-h-[calc(100dvh-10rem)] items-center justify-center px-5 py-10 text-ink">
      <div className="flex w-full max-w-lg flex-col items-center text-center">
        {art === "heidi" ? (
          <Heidi
            loading="lazy"
            width={796}
            height={444}
            className="mb-6 h-auto w-52 sm:w-60"
          />
        ) : picture ? (
          <img
            src={picture.src}
            alt=""
            // Every page carries its "not found" page along. Lazy keeps the
            // picture from downloading until someone actually sees it.
            loading="lazy"
            width={picture.width}
            height={picture.height}
            className={cn("mb-6 h-auto", picture.className)}
          />
        ) : (
          <BrandWordmark className="mb-8 w-48" />
        )}
        <h1 className="lettering text-balance text-3xl leading-tight">
          {title}
        </h1>
        {description ? (
          <div className="mt-2 max-w-md text-pretty text-[15px] text-ink-2">
            {description}
          </div>
        ) : null}
        {children}
        {actions ? (
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            {actions}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** There's nothing for you here. */
export const Lost = (props: { title: string; description: string }) => (
  <StatusCard
    art="lost"
    actions={
      <ButtonLink variant="primary" size="lg" href="/">
        Back to photos
      </ButtonLink>
    }
    {...props}
  />
);
