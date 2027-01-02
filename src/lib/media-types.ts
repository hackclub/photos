import type { PublicUser } from "./user-display";

/** A photo or video, as the browser gets it. */
export type MediaItem = {
  id: string;
  filename: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  duration: number | null;
  uploadedAt: string;
  takenAt: string;
  caption: string | null;
  latitude: number | null;
  longitude: number | null;
  likeCount: number;
  canDelete: boolean;
  thumbnailUrl: string | null;
  thumbnailLargeUrl: string | null;
  displayUrl: string | null;
  /** Shown until the photo is there. */
  color: string | null;
  blurDataURL: string | null;
  event: { id: string; name: string; slug: string };
  uploadedBy: PublicUser;
};
