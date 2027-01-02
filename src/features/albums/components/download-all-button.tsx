"use client";

import { IconDownload } from "@tabler/icons-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { buttonClass, COMPACT } from "@/components/ui/button-class";
import LoadingSpinner from "@/components/ui/loading-spinner";
import { downloadAlbum, usePacking } from "@/features/albums/download";

/** The whole album in one zip. */
export default function DownloadAllButton({
  eventId,
  signedIn,
}: {
  eventId: string;
  signedIn: boolean;
}) {
  const pathname = usePathname();
  const progress = usePacking(eventId);

  if (!signedIn) {
    return (
      <Link
        href={`/auth/signin?callbackUrl=${encodeURIComponent(pathname)}`}
        title="Sign in to download"
        className={buttonClass("secondary", "md", COMPACT)}
      >
        <IconDownload size={18} stroke={2.5} />
        <span className="max-sm:sr-only">Download all</span>
      </Link>
    );
  }
  if (progress !== null) {
    return (
      <button type="button" disabled className={buttonClass("secondary", "md")}>
        <LoadingSpinner size="sm" label={`Packing ${progress}%`} />
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={() => void downloadAlbum(eventId)}
      title="Download all"
      className={buttonClass("secondary", "md", COMPACT)}
    >
      <IconDownload size={18} stroke={2.5} />
      <span className="max-sm:sr-only">Download all</span>
    </button>
  );
}
