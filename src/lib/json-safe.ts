/**
 * Postgres refuses NUL characters and lone surrogates, and cameras write both
 * into their metadata. Clean everything a camera or a browser sends.
 */
const UNSAFE =
  // biome-ignore lint/suspicious/noControlCharactersInRegex: that's the point
  /\u0000|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

export const cleanString = (value: string) => value.replace(UNSAFE, "");

/** The same value as plain JSON, without what JSON or Postgres can't hold. */
export function toSafeJson(value: unknown): unknown {
  if (typeof value === "string") return cleanString(value);
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? undefined : value.toISOString();
  }
  if (value instanceof Uint8Array) {
    return value.length > 1024 * 1024
      ? undefined
      : Buffer.from(value).toString("base64");
  }
  if (Array.isArray(value)) {
    return value.map(toSafeJson).filter((item) => item !== undefined);
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).flatMap(([key, nested]) => {
        const safe = toSafeJson(nested);
        return safe === undefined ? [] : [[cleanString(key), safe]];
      }),
    );
  }
  return value;
}
