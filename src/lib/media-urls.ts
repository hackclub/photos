import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export type MediaSize = "sm" | "md" | "lg";
export type MediaVariant = "original" | "thumbnail";

const signingKey = createHash("sha256")
  .update(`media-access-v1:${process.env.NEXTAUTH_SECRET || "dev-insecure"}`)
  .digest();

const sign = (id: string, variant: MediaVariant, size: MediaSize | null) =>
  createHmac("sha256", signingKey)
    .update(`${id}\n${variant}\n${size ?? ""}`)
    .digest("base64url");

export function verifyMediaAccess(
  id: string,
  variant: MediaVariant,
  size: MediaSize | null,
  signature: string | null,
) {
  if (!signature) return false;
  const expected = Buffer.from(sign(id, variant, size));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export const parseMediaSize = (value: string | null): MediaSize | null =>
  value === "sm" || value === "md" || value === "lg" ? value : null;

/** Whoever gets one of these may see the photo. `version` is the blur state. */
function signedUrl(
  id: string,
  variant: MediaVariant,
  size: MediaSize,
  version: string | null = "none",
) {
  const path =
    variant === "thumbnail" ? `/media/${id}/thumbnail` : `/media/${id}`;
  const query = new URLSearchParams({
    sig: sign(id, variant, size),
    size,
    v: version ?? "none",
  });
  return `${path}?${query}`;
}

export const mediaThumbnailUrl = (
  id: string,
  size: "sm" | "md",
  version?: string | null,
) => signedUrl(id, "thumbnail", size, version);

export const mediaDisplayUrl = (id: string, version?: string | null) =>
  signedUrl(id, "original", "lg", version);

/** The file as it was uploaded, or its blurred copy. */
export const mediaOriginalUrl = (id: string) =>
  `/media/${id}?sig=${sign(id, "original", null)}`;

/** `small` is the size for cards, instead of the file as it was uploaded. */
export const bannerUrl = (
  type: "event-banner" | "series-banner",
  id: string,
  small = false,
) => `/assets/${type}/${id}${small ? "?size=sm" : ""}`;
