/** An error whose message is meant for the person who caused it. */
export class AppError extends Error {
  constructor(
    message: string,
    readonly status = 400,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function fail(message: string, status?: number): never {
  throw new AppError(message, status);
}

export function ensure(
  condition: unknown,
  message: string,
  status?: number,
): asserts condition {
  if (!condition) fail(message, status);
}

/** True when a write broke a unique constraint, through Drizzle or directly. */
export function isDuplicate(error: unknown): boolean {
  const { code, cause } = (error ?? {}) as { code?: string; cause?: unknown };
  return code === "23505" || (cause != null && isDuplicate(cause));
}
