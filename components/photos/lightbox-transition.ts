type Phase = "open" | "settling" | "closing" | "disposed";

/** Synchronous ownership of delayed work; React state only paints its result. */
export function createLightboxTransition() {
  let phase: Phase = "open";
  let generation = 0;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  function invalidate() {
    generation++;
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
  }
  return {
    get phase() {
      return phase;
    },
    activate() {
      if (phase === "disposed") {
        invalidate();
        phase = "open";
      }
    },
    reset() {
      if (phase === "closing" || phase === "disposed") return;
      invalidate();
      phase = "open";
    },
    begin(next: "settling" | "closing") {
      if (phase === "disposed" || phase === "closing") return null;
      invalidate();
      phase = next;
      return generation;
    },
    finish(token: number) {
      if (token !== generation || phase === "disposed" || phase === "closing")
        return false;
      phase = "open";
      return true;
    },
    schedule(token: number, delay: number, callback: () => void) {
      const timer = setTimeout(() => {
        timers.delete(timer);
        if (token === generation && phase !== "disposed") callback();
      }, delay);
      timers.add(timer);
    },
    dispose() {
      invalidate();
      phase = "disposed";
    },
  };
}
