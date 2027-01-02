"use client";

import Link from "next/link";
import { Spinner } from "@/components/ui/spinner";
import { useQuery } from "@/hooks/use-query";
import { Slide } from "./slide";

const POLL_MS = 5000;

/** The newest photo, as soon as it's there. */
export function LiveFeed() {
  const { data } = useQuery(
    "slides",
    { order: "newest", limit: 1 },
    { every: POLL_MS },
  );
  const photo = data?.[0];
  return (
    <div className="fixed inset-0 flex items-center justify-center overflow-hidden bg-black">
      {photo ? (
        <Slide key={photo.id} photo={photo} label="New photo" />
      ) : (
        <div className="flex flex-col items-center gap-4 text-ink-2">
          <img src="/lost.webp" alt="" width={256} className="opacity-50" />
          <Spinner size="sm" label="Waiting for new photos…" />
        </div>
      )}
      <Link
        href="/sign/feed"
        className="absolute right-4 top-4 rounded-full bg-ink px-5 py-2.5 text-[15px] font-bold text-outline opacity-0 transition-opacity duration-300 hover:opacity-100 focus-visible:opacity-100"
      >
        Stop feed
      </Link>
    </div>
  );
}
