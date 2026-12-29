import { submitBlurRequests } from "@/app/actions/blur-requests";
import { notify } from "@/components/ui/notify";
import { plainError } from "@/lib/plain-error";
import type { MediaItem } from "@/types/media";

/** Part of a photo, from 0 to 1 of its width and height. */
export type BlurRect = { x: number; y: number; width: number; height: number };
export type BlurSpot = BlurRect & { key: number };
export type BlurDrafts = Record<
  string,
  { media: MediaItem; spots: BlurSpot[] }
>;

export const canBlur = (item: MediaItem) => item.mimeType.startsWith("image/");

/** Sends them off and says how it went. You don't have to wait for it. */
export async function sendBlurs(drafts: BlurDrafts) {
  notify("Sending…");
  try {
    const result = await submitBlurRequests(
      Object.values(drafts).map(({ media, spots }) => ({
        mediaId: media.id,
        regions: spots.map(({ x, y, width, height }) => ({
          x,
          y,
          width,
          height,
        })),
      })),
    );
    notify(
      result.success
        ? "Sent! An admin will look at it."
        : (plainError(result.error) ?? "That didn't send. Try again?"),
    );
    return result.success;
  } catch {
    notify("That didn't send. Try again?");
    return false;
  }
}
