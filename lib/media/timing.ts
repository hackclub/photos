import { AsyncLocalStorage } from "node:async_hooks";

type TimingEntry = { name: string; duration: number };
const mediaTiming = new AsyncLocalStorage<TimingEntry[]>();

export function recordMediaTiming(name: string, start: number) {
  mediaTiming.getStore()?.push({ name, duration: performance.now() - start });
}

/**
 * Collects timings only for an explicitly requested diagnostic. Entries
 * contain fixed operation names and durations, never identifiers or URLs.
 */
export async function collectMediaTiming<T>(operation: () => Promise<T>) {
  const entries: TimingEntry[] = [];
  const start = performance.now();
  const result = await mediaTiming.run(entries, operation);
  entries.push({ name: "handler", duration: performance.now() - start });
  return {
    result,
    header: entries
      .map(({ name, duration }) => `${name};dur=${duration.toFixed(1)}`)
      .join(", "),
  };
}

export async function timeMediaStep<T>(
  name: string,
  operation: () => Promise<T>,
): Promise<T> {
  const entries = mediaTiming.getStore();
  if (!entries) return operation();
  const start = performance.now();
  try {
    return await operation();
  } finally {
    entries.push({ name, duration: performance.now() - start });
  }
}
