"use client";

import { useState, useTransition } from "react";
import { notify } from "@/components/ui/notify";
import { plainError } from "@/lib/plain-error";

// biome-ignore lint/suspicious/noConfusingVoidType: most handlers return nothing
export type Result = { success: boolean; error?: string } | void;

export function useAction<A extends readonly unknown[], R extends Result>(
  action: (...args: A) => R | Promise<R>,
  {
    onSuccess,
    toast = false,
  }: {
    onSuccess?: (result: Exclude<R, { success: false }>, ...args: A) => void;
    toast?: boolean;
  } = {},
) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const run = (...args: A) =>
    new Promise<boolean>((resolve) => {
      startTransition(async () => {
        setError(null);
        let problem: string | null = null;
        try {
          const result = await action(...args);
          if (result && !result.success) problem = plainError(result.error);
          else onSuccess?.(result as Exclude<R, { success: false }>, ...args);
        } catch {
          problem = plainError(null);
        }
        if (problem) {
          if (toast) notify(problem);
          else setError(problem);
        }
        resolve(!problem);
      });
    });

  return [run, { pending, error, setError }] as const;
}
