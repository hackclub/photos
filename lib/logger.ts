import pino from "pino";

const redactPaths = [
  "req.headers.authorization",
  "request.headers.authorization",
  "headers.authorization",
  "OTEL_EXPORTER_OTLP_HEADERS",
  "S3_SECRET_ACCESS_KEY",
  "S3_ACCESS_KEY_ID",
  "DATABASE_URL",
  "MIGRATION_DATABASE_URL",
  "REDIS_URL",
  "NEXTAUTH_SECRET",
  "HACKCLUB_CLIENT_SECRET",
  "SLACK_BOT_TOKEN",
  "SLACK_SIGNING_SECRET",
  "CRON_SECRET",
];

const pinoLogger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  base: {
    service_name: process.env.OTEL_SERVICE_NAME ?? "hackclub-photos",
    environment: process.env.NODE_ENV,
  },
  redact: {
    paths: redactPaths,
    censor: "[redacted]",
  },
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: {
    level(label) {
      return { level: label };
    },
  },
});

export const logger = {
  error: (...args: unknown[]) => write("error", args),
  warn: (...args: unknown[]) => write("warn", args),
  info: (...args: unknown[]) => write("info", args),
};

/**
 * A readable, bounded error record. Database errors embed the whole query and
 * every bound parameter (EXIF, image previews: ~16 KB per line), which buries
 * the one line that matters, so keep the first line, the driver's own message
 * and code, and a short stack.
 */
export function summarizeError(error: Error) {
  const cause = error.cause as
    | { message?: string; code?: string; detail?: string; constraint?: string }
    | undefined;
  const firstLine = (error.message ?? "").split("\n")[0].slice(0, 200);
  const frames = (error.stack ?? "")
    .split("\n")
    .filter((line) => line.trim().startsWith("at "))
    .slice(0, 6);
  return {
    type: error.name,
    message: firstLine,
    ...(cause?.message ? { cause: cause.message.slice(0, 300) } : {}),
    ...(cause?.code ? { code: cause.code } : {}),
    ...(cause?.detail ? { detail: cause.detail.slice(0, 300) } : {}),
    ...(cause?.constraint ? { constraint: cause.constraint } : {}),
    stack: frames,
  };
}

function write(level: "error" | "warn" | "info", args: unknown[]) {
  const log = (...a: unknown[]) =>
    (pinoLogger[level] as (...a: unknown[]) => void).apply(pinoLogger, a);
  const [first, ...rest] = args;
  // Call sites use console-style `logger.error("message", error)`. Pino would
  // treat the extra arguments as format values and silently drop an Error, so
  // move them into structured fields.
  if (typeof first === "string" && rest.length > 0) {
    const errors = rest.filter((arg): arg is Error => arg instanceof Error);
    const others = rest.filter((arg) => !(arg instanceof Error));
    log(
      {
        ...(errors.length > 0 ? { err: summarizeError(errors[0]) } : {}),
        ...(others.length > 0 ? { details: others } : {}),
      },
      first,
    );
    return;
  }
  log(...args);
}

export function serializeError(error: unknown) {
  if (error instanceof Error) {
    return {
      type: error.name,
      message: error.message,
      stack: error.stack,
      cause: error.cause,
    };
  }

  return { message: String(error) };
}
