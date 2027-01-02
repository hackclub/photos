"use client";

import { useEffect, useState } from "react";
import { notify } from "@/components/ui/notify";

/** Copies text, and is `copied` for a moment afterwards. */
export function useCopy() {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      notify("Your browser won't let us copy that.");
    }
  };
  return [copied, copy] as const;
}
