"use client";
import { IconArrowLeft } from "@tabler/icons-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { buttonClass } from "@/components/ui/button-class";
import LoadingSpinner from "@/components/ui/loading-spinner";
import { getLatestMedia } from "@/features/signage/actions";
import { logger } from "@/lib/client-logger";

type MediaItem = {
  id: string;
  url: string;
  width: number | null;
  height: number | null;
  caption: string | null;
  uploadedBy: {
    name: string;
  };
};
export default function LiveFeedPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [currentMedia, setCurrentMedia] = useState<MediaItem | null>(null);
  const [isStarted, setIsStarted] = useState(false);
  const lastMediaId = useRef<string | null>(null);
  useEffect(() => {
    const autoStart = searchParams.get("start") === "true";
    if (autoStart) {
      setIsStarted(true);
    }
  }, [searchParams]);
  useEffect(() => {
    if (!isStarted) return;
    const fetchLatest = async () => {
      try {
        const res = await getLatestMedia(1);
        if (res.success && res.media && res.media.length > 0) {
          const latest = res.media[0];
          if (latest.id !== lastMediaId.current) {
            lastMediaId.current = latest.id;
            setCurrentMedia(latest as MediaItem);
          }
        }
      } catch (error) {
        logger.error("Error fetching latest media:", error);
      }
    };
    fetchLatest();
    const interval = setInterval(fetchLatest, 5000);
    return () => clearInterval(interval);
  }, [isStarted]);
  if (!isStarted) {
    return (
      <div className="min-h-dvh bg-canvas text-ink flex flex-col items-center justify-center p-8">
        <div className="max-w-md w-full space-y-8 text-center">
          <div className="flex items-center justify-between mb-8">
            <Link
              prefetch={false}
              href="/sign"
              className="text-ink-2 hover:text-white transition-colors"
            >
              <IconArrowLeft className="w-6 h-6" />
            </Link>
            <h1 className="lettering text-4xl leading-tight">Live feed</h1>
            <div className="w-6" />
          </div>

          <p className="text-ink-2 text-lg mb-8">
            Shows the newest photo as soon as it is uploaded.
          </p>

          <button
            onClick={() => {
              const params = new URLSearchParams();
              params.set("start", "true");
              router.push(`/sign/feed?${params.toString()}`);
            }}
            className={buttonClass("primary", "lg", "w-full")}
          >
            Start live feed
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="fixed inset-0 bg-black flex items-center justify-center overflow-hidden">
      {currentMedia ? (
        <div className="relative w-full h-full animate-fade-in">
          <Image
            src={currentMedia.url}
            alt="Live Feed"
            fill
            className="object-contain"
            unoptimized
          />

          <div className="absolute bottom-8 left-8 animate-pop max-w-2xl -rotate-1 rounded-2xl bg-ink px-6 py-4 text-outline">
            <p className="text-lg font-bold">
              New photo by {currentMedia.uploadedBy.name}
            </p>
            {currentMedia.caption && (
              <p className="lettering text-3xl leading-tight">
                {currentMedia.caption}
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="text-white flex flex-col items-center gap-4">
          <Image
            src="/lost.webp"
            alt="No photos yet"
            width={256}
            height={256}
            className="object-contain opacity-50"
            unoptimized
          />
          <div className="flex items-center gap-3">
            <LoadingSpinner size="sm" />
            <p className="text-ink-2">Waiting for new photos...</p>
          </div>
        </div>
      )}

      <div className="absolute top-4 right-4 opacity-0 hover:opacity-100 transition-opacity duration-300">
        <button
          onClick={() => setIsStarted(false)}
          className="rounded-full bg-ink px-5 py-2.5 text-[15px] font-bold text-outline"
        >
          Stop Feed
        </button>
      </div>
    </div>
  );
}
