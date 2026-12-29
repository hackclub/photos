"use client";
import {
  IconArrowLeft,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerSkipForwardFilled,
  IconPlayerStopFilled,
} from "@tabler/icons-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  getRandomMedia,
  getRandomMediaIds,
  getSeriesAndEvents,
} from "@/app/actions/signage";
import { buttonClass } from "@/components/ui/button-class";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import UserAvatar from "@/components/ui/UserAvatar";
import { logger } from "@/lib/client-logger";

type MediaItem = {
  id: string;
  url: string;
  width: number | null;
  height: number | null;
  caption: string | null;
  uploadedBy: {
    name: string;
    slackId?: string | null;
  };
};
type Config = {
  interval: number;
  seriesId: string;
  eventId: string;
  fitToScreen: boolean;
};
export default function RandomSignagePage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [config, setConfig] = useState<Config>({
    interval: 10,
    seriesId: "",
    eventId: "",
    fitToScreen: false,
  });
  useEffect(() => {
    const interval = searchParams.get("interval");
    const seriesId = searchParams.get("seriesId");
    const eventId = searchParams.get("eventId");
    const fitToScreen = searchParams.get("fitToScreen") === "true";
    const autoStart = searchParams.get("start") === "true";
    if (interval || seriesId || eventId || fitToScreen) {
      setConfig((prev) => ({
        ...prev,
        interval: interval ? parseInt(interval, 10) : prev.interval,
        seriesId: seriesId || prev.seriesId,
        eventId: eventId || prev.eventId,
        fitToScreen: fitToScreen,
      }));
    }
    if (autoStart) {
      setIsPlaying(true);
    }
  }, [searchParams]);
  const [options, setOptions] = useState<{
    series: {
      id: string;
      name: string;
    }[];
    events: {
      id: string;
      name: string;
      seriesId: string | null;
    }[];
  }>({ series: [], events: [] });
  const [currentMedia, setCurrentMedia] = useState<MediaItem | null>(null);
  const [nextMedia, setNextMedia] = useState<MediaItem | null>(null);
  const [loading, setLoading] = useState(false);
  const [_error, setError] = useState("");
  const mediaQueue = useRef<MediaItem[]>([]);
  const prefetchThreshold = 3;
  useEffect(() => {
    Promise.all([getSeriesAndEvents(), getRandomMediaIds(1)]).then(([res]) => {
      if (res.success) {
        setOptions({
          series: res.series || [],
          events: res.events || [],
        });
      }
    });
  }, []);
  const fetchMoreMedia = useCallback(async () => {
    if (loading) return;
    setLoading(true);
    try {
      const res = await getRandomMedia(
        {
          seriesId: config.seriesId || undefined,
          eventId: config.eventId || undefined,
        },
        10,
      );
      if (res.success && res.media) {
        mediaQueue.current = [
          ...mediaQueue.current,
          ...(res.media as MediaItem[]),
        ];
        if (!currentMedia && mediaQueue.current.length > 0) {
          const next = mediaQueue.current.shift();
          if (next) setCurrentMedia(next);
        }
      } else {
        setError("Failed to load media");
      }
    } catch (e) {
      logger.error(e);
      setError("Error loading media");
    } finally {
      setLoading(false);
    }
  }, [config, loading, currentMedia]);
  useEffect(() => {
    if (isPlaying && mediaQueue.current.length === 0) {
      fetchMoreMedia();
    }
  }, [isPlaying, fetchMoreMedia]);
  const advanceSlide = useCallback(() => {
    if (mediaQueue.current.length > 0) {
      const next = mediaQueue.current.shift();
      if (next) {
        setCurrentMedia(next);
        if (mediaQueue.current.length < prefetchThreshold) {
          fetchMoreMedia();
        }
      }
    } else {
      fetchMoreMedia();
    }
  }, [fetchMoreMedia]);
  useEffect(() => {
    if (!isPlaying || isPaused) return;
    const timer = setInterval(advanceSlide, config.interval * 1000);
    return () => clearInterval(timer);
  }, [isPlaying, isPaused, config.interval, advanceSlide]);
  useEffect(() => {
    if (mediaQueue.current.length > 0) {
      setNextMedia(mediaQueue.current[0]);
    }
  });
  if (isPlaying) {
    return (
      <div className="fixed inset-0 bg-black flex items-center justify-center overflow-hidden">
        {nextMedia && (
          <div className="hidden">
            <Image src={nextMedia.url} alt="preload" width={100} height={100} />
          </div>
        )}

        {currentMedia ? (
          <div className="relative w-full h-full animate-fade-in">
            <Image
              src={currentMedia.url}
              alt="Random"
              fill
              className={`${config.fitToScreen ? "object-cover" : "object-contain"}`}
              onError={() => {
                logger.warn("Image failed to load, skipping...");
                advanceSlide();
              }}
              unoptimized
            />

            <div className="absolute bottom-8 left-8 animate-pop max-w-2xl -rotate-1 rounded-2xl bg-ink px-6 py-4 text-outline">
              {currentMedia.caption && (
                <p className="lettering mb-2 text-3xl leading-tight">
                  {currentMedia.caption}
                </p>
              )}
              <div className="flex items-center gap-3">
                <UserAvatar user={currentMedia.uploadedBy} size="sm" />
                <p className="text-lg font-bold">
                  Photo by {currentMedia.uploadedBy.name}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4">
            <LoadingSpinner size="xl" />
            <p className="text-ink-2">Loading photos...</p>
          </div>
        )}

        <div
          className={`absolute top-4 right-4 transition-opacity duration-300 flex gap-2 ${isPaused ? "opacity-100" : "opacity-0 hover:opacity-100"}`}
        >
          <button
            onClick={() => setIsPaused(!isPaused)}
            className="rounded-full bg-ink p-3 text-outline transition-transform duration-300 ease-spring motion-safe:hover:scale-110 motion-safe:active:scale-90"
            title={isPaused ? "Resume" : "Pause"}
          >
            {isPaused ? (
              <IconPlayerPlayFilled className="w-6 h-6" />
            ) : (
              <IconPlayerPauseFilled className="w-6 h-6" />
            )}
          </button>
          <button
            onClick={advanceSlide}
            className="rounded-full bg-ink p-3 text-outline transition-transform duration-300 ease-spring motion-safe:hover:scale-110 motion-safe:active:scale-90"
            title="Skip"
          >
            <IconPlayerSkipForwardFilled className="w-6 h-6" />
          </button>
          <button
            onClick={() => {
              setIsPlaying(false);
              setIsPaused(false);
            }}
            className="rounded-full bg-ink p-3 text-outline transition-transform duration-300 ease-spring motion-safe:hover:scale-110 motion-safe:active:scale-90"
            title="Stop"
          >
            <IconPlayerStopFilled className="w-6 h-6" />
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="min-h-dvh bg-canvas text-ink p-8 flex flex-col items-center justify-center">
      <div className="max-w-md w-full space-y-8">
        <div className="flex items-center justify-between">
          <Link
            prefetch={false}
            href="/sign"
            className="text-ink-2 hover:text-white transition-colors"
          >
            <IconArrowLeft className="w-6 h-6" />
          </Link>
          <h1 className="lettering text-4xl leading-tight">Slideshow</h1>
          <div className="w-6" />
        </div>

        <div className="space-y-5">
          <div>
            <label className="mb-1.5 block text-[15px] font-bold text-ink">
              Seconds per photo
            </label>
            <input
              type="number"
              min="3"
              value={config.interval}
              onChange={(e) =>
                setConfig({
                  ...config,
                  interval: parseInt(e.target.value, 10) || 5,
                })
              }
              className="h-12 w-full rounded-ctl bg-raised px-4 text-[15px] font-semibold text-ink "
            />
          </div>

          <div>
            <label className="mb-1.5 block text-[15px] font-bold text-ink">
              Folder
            </label>
            <select
              value={config.seriesId}
              onChange={(e) =>
                setConfig({ ...config, seriesId: e.target.value, eventId: "" })
              }
              className="h-12 w-full rounded-ctl bg-raised px-4 text-[15px] font-semibold text-ink "
            >
              <option value="">All folders</option>
              {options.series.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-[15px] font-bold text-ink">
              Album
            </label>
            <select
              value={config.eventId}
              onChange={(e) =>
                setConfig({ ...config, eventId: e.target.value })
              }
              className="h-12 w-full rounded-ctl bg-raised px-4 text-[15px] font-semibold text-ink "
            >
              <option value="">All albums</option>
              {options.events
                .filter(
                  (e) => !config.seriesId || e.seriesId === config.seriesId,
                )
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
            </select>
          </div>

          <div className="flex items-center gap-3">
            <input
              type="checkbox"
              id="fitToScreen"
              checked={config.fitToScreen}
              onChange={(e) =>
                setConfig({ ...config, fitToScreen: e.target.checked })
              }
              className="w-5 h-5 rounded-lg border-line bg-surface text-danger "
            />
            <label
              htmlFor="fitToScreen"
              className="text-[15px] font-bold text-ink select-none cursor-pointer"
            >
              Fill the screen (crops photos)
            </label>
          </div>

          <button
            onClick={() => {
              const params = new URLSearchParams();
              params.set("interval", config.interval.toString());
              if (config.seriesId) params.set("seriesId", config.seriesId);
              if (config.eventId) params.set("eventId", config.eventId);
              if (config.fitToScreen) params.set("fitToScreen", "true");
              params.set("start", "true");
              router.push(`/sign/random?${params.toString()}`);
            }}
            className={buttonClass("primary", "lg", "w-full")}
          >
            <IconPlayerPlayFilled className="w-5 h-5" />
            Start slideshow
          </button>
        </div>
      </div>
    </div>
  );
}
