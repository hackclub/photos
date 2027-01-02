"use client";

import {
  IconDownload,
  IconHeart,
  IconHeartFilled,
  IconInfoCircle,
  IconShare3,
  IconX,
} from "@tabler/icons-react";
import type { ComponentProps, ReactNode } from "react";
import { useViewer } from "@/components/layout/viewer-provider";
import { notify } from "@/components/ui/notify";
import { getDownloadUrl } from "@/features/gallery/actions";
import { mediaDate } from "@/features/gallery/lib/layout";
import { createShareLink } from "@/features/lightbox/actions";
import { loadPhotoInfo } from "@/features/lightbox/lib/photo-info";
import type { useLike } from "@/features/lightbox/lib/use-like";
import { cn } from "@/lib/cn";
import type { MediaItem } from "@/lib/media-types";
import { saveFile } from "@/lib/save-file";
import { ViewerMenu } from "./viewer-menu";

const dayFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

async function download({ id }: MediaItem) {
  const { url } = await getDownloadUrl(id);
  if (url) saveFile(url);
  else notify("Couldn't start the download");
}

async function share({ id }: MediaItem) {
  const { token } = await createShareLink(id, "view");
  if (!token) return notify("Couldn't create a link");
  const url = `${window.location.origin}/share/${token}`;
  await navigator.clipboard.writeText(url).then(
    () => notify("Link copied"),
    () => notify(url),
  );
}

/** What it is, and what you can do with it. */
export function ViewerBar({
  item,
  like,
  infoOpen,
  onInfo,
  onClose,
  onDeleted,
  style,
}: {
  item: MediaItem;
  like: ReturnType<typeof useLike>;
  infoOpen: boolean;
  onInfo: () => void;
  onClose: () => void;
  onDeleted: () => void;
  style: ComponentProps<"div">["style"];
}) {
  const viewer = useViewer();
  const day = dayFormat.format(mediaDate(item));
  return (
    <div
      data-no-gesture
      className="viewer-bar absolute left-0 top-0 z-30 flex h-14 touch-none items-center gap-1 px-2 text-white transition-opacity duration-200 sm:px-3"
      style={style}
    >
      <BarButton label="Close" onClick={onClose}>
        <IconX size={23} stroke={2.25} />
      </BarButton>
      <div className="ml-1 min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold leading-tight text-ink">
          {item.caption || item.event.name}
        </p>
        <p className="truncate text-[13px] font-medium text-ink-2">
          {item.caption ? `${item.event.name} · ${day}` : day}
        </p>
      </div>
      <BarButton
        label={like.liked ? "Unlike" : "Like"}
        onClick={like.toggle}
        className={like.likeCount > 0 ? "w-auto px-3" : undefined}
      >
        {like.liked ? (
          <span className="heart-pop">
            <IconHeartFilled size={22} className="text-hc-red" />
          </span>
        ) : (
          <IconHeart size={22} stroke={2.25} />
        )}
        {like.likeCount > 0 ? (
          <span className="text-[15px] font-bold tabular-nums">
            {like.likeCount}
          </span>
        ) : null}
      </BarButton>
      <BarButton
        label="Share link"
        onClick={() => (viewer ? share(item) : notify("Sign in to share"))}
      >
        <IconShare3 size={22} stroke={2.25} />
      </BarButton>
      <BarButton label="Download" onClick={() => download(item)}>
        <IconDownload size={22} stroke={2.25} />
      </BarButton>
      <BarButton
        label="Info"
        aria-pressed={infoOpen}
        // You're about to press it.
        onPointerEnter={() => loadPhotoInfo(item.id)}
        onPointerDown={() => loadPhotoInfo(item.id)}
        onClick={onInfo}
      >
        <IconInfoCircle size={22} stroke={2.25} />
      </BarButton>
      <ViewerMenu item={item} onDeleted={onDeleted} />
    </div>
  );
}

export const BAR_BUTTON =
  "inline-flex h-10 w-10 items-center justify-center gap-1.5 rounded-full text-ink transition-[transform,background-color] duration-200 ease-snap hover:bg-white/15 aria-expanded:bg-white/15 aria-pressed:bg-white/15 jiggly:active:scale-90";

function BarButton({
  label,
  className,
  ...props
}: ComponentProps<"button"> & { label: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(BAR_BUTTON, className)}
      {...props}
    />
  );
}
