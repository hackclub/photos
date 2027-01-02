type State = { active: number; waiting: (() => void)[] };

const globals = globalThis as { photosLimiters?: Map<string, State> };
globals.photosLimiters ??= new Map();
const states = globals.photosLimiters;

/** Runs at most `maxActive` at once, and throws when more than `maxQueued` wait. */
export function createLimiter(
  name: string,
  maxActive: number,
  maxQueued = Number.POSITIVE_INFINITY,
) {
  const state = states.get(name) ?? { active: 0, waiting: [] };
  states.set(name, state);

  return async <T>(work: () => Promise<T>): Promise<T> => {
    if (state.active < maxActive) state.active++;
    else if (state.waiting.length >= maxQueued) {
      throw new Error(`${name} is busy; retry later`);
    } else await new Promise<void>((resolve) => state.waiting.push(resolve));

    try {
      return await work();
    } finally {
      // Whoever waits next takes over this place.
      const next = state.waiting.shift();
      if (next) next();
      else state.active--;
    }
  };
}

/** Runs `work` on everything, `atOnce` at a time. */
export async function forEachLimit<T>(
  items: readonly T[],
  atOnce: number,
  work: (item: T, index: number) => Promise<void>,
  shouldContinue = () => true,
) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(atOnce, items.length) }, async () => {
      while (next < items.length && shouldContinue()) {
        const index = next++;
        await work(items[index], index);
      }
    }),
  );
}
