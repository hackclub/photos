/**
 * Where a photo's files live.
 *
 *   media/<id>/original.<ext>         as uploaded
 *   media/<id>/thumbnail.jpg          a video's poster, made by the browser
 *   media/<id>/blur-requests/...      blurred copies
 *   derived/<id>/<blur state>/<kind>  generated sizes
 */

export type DerivativeKind = "s" | "t" | "d";

const BLUR_TAGS = ["none", "pending", "approved", "rejected"] as const;
export type BlurTag = (typeof BLUR_TAGS)[number];
const KINDS: DerivativeKind[] = ["s", "t", "d"];

export const blurTag = (status?: string | null): BlurTag =>
  BLUR_TAGS.find((tag) => tag === status) ?? "none";

export const posterKey = (mediaId: string) => `media/${mediaId}/thumbnail.jpg`;

export const derivativeKey = (
  mediaId: string,
  tag: BlurTag,
  kind: DerivativeKind,
) => `derived/${mediaId}/${tag}/${kind}.jpg`;

export const derivativeKeys = (
  mediaId: string,
  tags: readonly BlurTag[] = BLUR_TAGS,
) =>
  tags.flatMap((tag) => KINDS.map((kind) => derivativeKey(mediaId, tag, kind)));

export function originalKey(mediaId: string, filename: string) {
  const extension = filename.split(".").pop()?.toLowerCase() ?? "";
  const safe = /^[a-z0-9]{1,12}$/.test(extension) ? extension : "bin";
  return `media/${mediaId}/original.${safe}`;
}

export const mediaIdFromKey = (key: string) =>
  /^media\/([0-9a-f-]{36})\/[\w.-]+$/i.exec(key)?.[1] ?? null;
