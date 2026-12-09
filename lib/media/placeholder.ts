/** Never expose a preview generated before the photo's current moderation state. */
export function readBlurDataURL(metadata: unknown, blurStatus?: string | null) {
  const preview = metadata as {
    blurDataURL?: unknown;
    placeholderTag?: unknown;
  } | null;
  const value = preview?.blurDataURL;
  return preview?.placeholderTag === (blurStatus ?? "none") &&
    typeof value === "string" &&
    value.startsWith("data:image/jpeg;base64,") &&
    value.length <= 2048
    ? value
    : null;
}
