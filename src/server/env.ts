const isBuild = process.env.NEXT_PHASE === "phase-production-build";

/** A required variable. `next build` runs without most of them. */
export function requireEnv(name: string) {
  const value = process.env[name]?.trim();
  if (value) return value;
  if (isBuild) return `build-placeholder-${name.toLowerCase()}`;
  throw new Error(`Missing required environment variable: ${name}`);
}

export function numberEnv(
  name: string,
  { fallback, min, max }: { fallback: number; min: number; max: number },
) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(value)));
}
