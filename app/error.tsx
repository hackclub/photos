"use client";
import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui/kit";
import { buttonClass } from "@/components/ui/button-class";
import { logger } from "@/lib/client-logger";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & {
    digest?: string;
  };
  reset: () => void;
}) {
  useEffect(() => {
    logger.error(error);
  }, [error]);
  return (
    <div className="mx-auto flex min-h-[70dvh] max-w-sm flex-col items-center justify-center px-6 text-center">
      <h1 className="text-xl font-semibold tracking-tight text-ink">
        Something went wrong
      </h1>
      <p className="mt-2 text-sm text-ink-2">
        An unexpected error occurred. Try again, or head back home.
      </p>
      {error.digest && (
        <p className="mt-3 font-mono text-xs text-ink-3">
          Error ID: {error.digest}
        </p>
      )}
      <div className="mt-6 flex items-center gap-2">
        <Button variant="primary" onClick={reset}>
          Try again
        </Button>
        <Link prefetch={false} href="/" className={buttonClass("secondary")}>
          Go home
        </Link>
      </div>
    </div>
  );
}
