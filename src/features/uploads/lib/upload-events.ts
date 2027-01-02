import type { MediaItem } from "@/lib/media-types";

/** Fired on `window` after each photo finishes uploading and is finalized. */
export const PHOTOS_UPLOADED_EVENT = "photos:uploaded";

export type PhotosUploadedDetail = { eventId: string; item: MediaItem };

export function dispatchPhotosUploaded(detail: PhotosUploadedDetail) {
  window.dispatchEvent(
    new CustomEvent<PhotosUploadedDetail>(PHOTOS_UPLOADED_EVENT, { detail }),
  );
}
