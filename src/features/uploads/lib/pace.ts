const FEWEST = 3;
const FIRST = 10;

/**
 * How many uploads run at once. Goes up for as long as that makes things
 * faster, and down when they slow down or fail.
 */
export function createPace(most: number) {
  let limit = Math.min(FIRST, most);
  let best = 0;
  const lower = (factor: number) => {
    limit = Math.max(Math.min(FEWEST, most), Math.floor(limit * factor));
  };
  return {
    get limit() {
      return limit;
    },
    /** Call every now and then with the bytes per second. */
    sample(speed: number, running: number) {
      // With fewer running than allowed, the limit isn't what holds it back.
      if (running < limit) return;
      if (speed > best * 1.1) {
        best = speed;
        limit = Math.min(most, Math.ceil(limit * 1.4));
      } else if (speed < best * 0.6) {
        best = speed;
        lower(0.7);
      }
    },
    failed() {
      best = 0;
      lower(0.5);
    },
  };
}
