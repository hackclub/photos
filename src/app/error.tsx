"use client";
import Link from "next/link";
import { useEffect } from "react";
import { buttonClass } from "@/components/ui/button-class";
import { Button } from "@/components/ui/kit";
import { StatusCard } from "@/components/ui/status-card";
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
    <StatusCard
      art="lost"
      title="Oops, that broke"
      description={
        <>
          <p>It's us, not you. Try again?</p>
          {error.digest ? (
            <p className="mt-3 font-mono text-sm">{error.digest}</p>
          ) : null}
        </>
      }
      actions={
        <>
          <Button variant="primary" size="lg" onClick={reset}>
            Try again
          </Button>
          <Link
            prefetch={false}
            href="/"
            className={buttonClass("secondary", "lg")}
          >
            Back to photos
          </Link>
        </>
      }
    />
  );
}
