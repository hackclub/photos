"use client";

import { useEffect } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { StatusCard } from "@/components/ui/status-card";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => console.error(error), [error]);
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
          <ButtonLink size="lg" href="/">
            Back to photos
          </ButtonLink>
        </>
      }
    />
  );
}
