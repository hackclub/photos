"use client";

import { useCallback, useEffect, useEffectEvent, useState } from "react";
import {
  type QueryInput,
  type QueryName,
  type QueryOutput,
  query,
} from "@/lib/query";

const ask = query as <N extends QueryName>(
  name: N,
  input: QueryInput<N>,
  signal: AbortSignal,
) => Promise<QueryOutput<N>>;

/**
 * Loads something for as long as it's on screen. `null` input means not now.
 * While a new input loads you keep seeing what was there.
 */
export function useQuery<N extends QueryName>(
  name: N,
  input: QueryInput<N> | null,
  { every }: { every?: number } = {},
) {
  const [data, setData] = useState<QueryOutput<N> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(input !== null);
  const [round, setRound] = useState(0);
  const key = input === null ? null : JSON.stringify([name, input]);

  const load = useEffectEvent(async (signal: AbortSignal) => {
    try {
      const next = await ask(name, input as QueryInput<N>, signal);
      if (signal.aborted) return;
      setData(next);
      setError(null);
    } catch (problem) {
      if (signal.aborted) return;
      setError(problem instanceof Error ? problem.message : "Couldn't load it");
    }
    setLoading(false);
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: key stands for input, round asks again
  useEffect(() => {
    if (key === null) {
      setLoading(false);
      return;
    }
    const stop = new AbortController();
    setLoading(true);
    void load(stop.signal);
    return () => stop.abort();
  }, [key, round]);

  const refresh = useCallback(() => setRound((count) => count + 1), []);

  useEffect(() => {
    if (!every || key === null) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, every);
    return () => clearInterval(timer);
  }, [every, key, refresh]);

  return { data, setData, error, loading, refresh };
}
