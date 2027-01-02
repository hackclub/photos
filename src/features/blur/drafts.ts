import { notify } from "@/components/ui/notify";
import type { MediaItem } from "@/lib/media-types";
import { plainError } from "@/lib/plain-error";
import { requestBlur } from "./actions";

/** Part of a photo, from 0 to 1 of its width and height. */
export type BlurRect = { x: number; y: number; width: number; height: number };
export type BlurSpot = BlurRect & { key: number };
export type BlurDrafts = Record<
  string,
  { media: MediaItem; spots: BlurSpot[] }
>;

export const SENT = "Sent! An admin will look at it.";

export const canBlur = (item: MediaItem) => item.mimeType.startsWith("image/");

/** Sends them off and says how it went. You don't have to wait for it. */
export async function sendBlurs(drafts: BlurDrafts) {
  notify("Sending…");
  const requests = Object.values(drafts).map(({ media, spots }) => ({
    mediaId: media.id,
    regions: spots.map(({ key: _, ...region }) => region),
  }));
  const result = await requestBlur(requests).catch(() => null);
  notify(result?.success ? SENT : plainError(result?.error));
  return Boolean(result?.success);
}
