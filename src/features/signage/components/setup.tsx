import { IconArrowLeft } from "@tabler/icons-react";
import Link from "next/link";
import type { ReactNode } from "react";

/** What you see before you start one. A plain form: its answers are the link. */
export function Setup({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <main className="flex min-h-dvh items-center justify-center p-8">
      <form className="w-full max-w-md space-y-5">
        <input type="hidden" name="start" value="true" />
        <div className="mb-8 grid grid-cols-[1.5rem_1fr_1.5rem] items-center">
          <Link
            prefetch={false}
            href="/sign"
            aria-label="Back"
            className="text-ink-2 transition-colors hover:text-white"
          >
            <IconArrowLeft />
          </Link>
          <h1 className="lettering text-center text-4xl leading-tight">
            {title}
          </h1>
        </div>
        {children}
      </form>
    </main>
  );
}
