"use client";

import { useEffect, useState } from "react";
import { checkHandle } from "@/features/users/actions";
import { useDebounced } from "@/hooks/use-debounced";
import { plainError } from "@/lib/plain-error";

const SHORTEST = 3;

/** The name you're writing, and whether you can have it. */
export function useHandle() {
  const [value, setValue] = useState("");
  const wanted = useDebounced(value, 350);
  const [answer, setAnswer] = useState<{
    handle: string;
    error: string | null;
  } | null>(null);
  useEffect(() => {
    if (wanted.length < SHORTEST) return;
    let stale = false;
    checkHandle(wanted)
      .then(({ error }) => (error ? plainError(error) : null))
      .catch(() => "Couldn't check that one. Try again?")
      .then((error) => {
        if (!stale) setAnswer({ handle: wanted, error });
      });
    return () => {
      stale = true;
    };
  }, [wanted]);
  const current = answer?.handle === value ? answer : null;
  return {
    value,
    set: (text: string) =>
      setValue(
        text
          .toLowerCase()
          .replace(/[\s-]+/g, "_")
          .replace(/[^a-z0-9_]/g, ""),
      ),
    isFree: current !== null && !current.error,
    isChecking: value.length >= SHORTEST && !current,
    error: current?.error ?? null,
  };
}
