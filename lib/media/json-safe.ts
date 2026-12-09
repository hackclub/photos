/**
 * Postgres rejects the NUL character (U+0000) in jsonb and text, and a lone
 * surrogate cannot be encoded. Camera IPTC/XMP fields (Canon's
 * ApplicationRecordVersion is "\u0000\u0004") contain them, so any metadata a
 * camera or browser supplies must be cleaned before it is stored.
 */
// biome-ignore lint/suspicious/noControlCharactersInRegex: that is the point
const UNSAFE =
  /\u0000|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

export function cleanString(value: string) {
  return value.replace(UNSAFE, "");
}

export function stripJsonUnsafe<T>(value: T): T {
  if (typeof value === "string") return cleanString(value) as T;
  if (Array.isArray(value)) {
    return value.map((item) => stripJsonUnsafe(item)) as T;
  }
  if (value && typeof value === "object" && !(value instanceof Date)) {
    const clean: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value)) {
      clean[cleanString(key)] = stripJsonUnsafe(nested);
    }
    return clean as T;
  }
  return value;
}
