"use client";
import { IconMapPinFilled, IconX } from "@tabler/icons-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import LoadingSpinner from "@/components/ui/loading-spinner";
import { logger } from "@/lib/client-logger";
import { cn } from "@/lib/cn";
import { NOMINATIM_API_URL } from "@/lib/constants";

export interface Location {
  /** Short, like "Tokyo Tower" or "Tokyo". */
  displayName: string;
  city: string;
  country: string;
  latitude: number;
  longitude: number;
}
interface Found extends Location {
  key: string;
  /** Where that is, for telling two Springfields apart. */
  detail: string;
}
interface NominatimResult {
  place_id: number;
  name?: string;
  display_name: string;
  address?: Record<string, string | undefined>;
  lat: string;
  lon: string;
}

function toPlace(item: NominatimResult): Found {
  const parts = item.display_name.split(", ");
  const at = item.address ?? {};
  return {
    key: String(item.place_id),
    displayName: item.name || parts[0],
    detail: parts.slice(1).join(", "),
    city:
      at.city ||
      at.town ||
      at.village ||
      at.municipality ||
      at.county ||
      at.state ||
      "",
    country: at.country || "",
    latitude: Number.parseFloat(item.lat),
    longitude: Number.parseFloat(item.lon),
  };
}

/** Pasted from a map app: "35.6586, 139.7454". */
function coordinates(text: string): Found | null {
  const match = text.match(
    /^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/,
  );
  if (!match) return null;
  const [latitude, longitude] = [Number(match[1]), Number(match[2])];
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return {
    key: "coordinates",
    displayName: `${latitude}, ${longitude}`,
    detail: "This exact spot",
    city: "",
    country: "",
    latitude,
    longitude,
  };
}

/** Type a place, pick it from the list. */
export default function LocationSearch({
  onLocationSelect,
  onClear,
  value = "",
  placeholder = "Search for a place",
  id,
}: {
  onLocationSelect: (location: Location) => void;
  onClear?: () => void;
  /** The place that's picked already. */
  value?: string;
  placeholder?: string;
  id?: string;
}) {
  const [query, setQuery] = useState<string | null>(null);
  const [results, setResults] = useState<Found[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [place, setPlace] = useState({ top: 0, left: 0, width: 0, max: 320 });
  const wrapper = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const text = query?.trim() ?? "";

  // Only the last thing you typed counts; anything older is called off.
  useEffect(() => {
    setFailed(false);
    if (text.length < 3) {
      setResults(null);
      setLoading(false);
      return;
    }
    const spot = coordinates(text);
    if (spot) {
      setResults([spot]);
      setLoading(false);
      return;
    }
    const stop = new AbortController();
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(
          `${NOMINATIM_API_URL}/search?format=json&limit=6&addressdetails=1&accept-language=en&q=${encodeURIComponent(text)}`,
          { signal: stop.signal },
        );
        if (!response.ok) throw new Error(`Place search: ${response.status}`);
        setResults(((await response.json()) as NominatimResult[]).map(toPlace));
        setActive(0);
        setLoading(false);
      } catch (error) {
        if (stop.signal.aborted) return;
        logger.error("Error searching location:", error);
        setResults(null);
        setFailed(true);
        setLoading(false);
      }
    }, 500);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [text]);

  const showing = open && text.length >= 3 && (results !== null || failed);

  // Portalled, because in the bulk table a normal dropdown would be cut off.
  useLayoutEffect(() => {
    if (!showing) return;
    const follow = () => {
      const box = wrapper.current?.getBoundingClientRect();
      if (!box) return;
      const width = Math.min(Math.max(box.width, 280), window.innerWidth - 24);
      const bottom = window.visualViewport?.height ?? window.innerHeight;
      setPlace({
        top: box.bottom + 6,
        left: Math.max(12, Math.min(box.left, window.innerWidth - width - 12)),
        width,
        max: Math.max(150, Math.min(340, bottom - box.bottom - 18)),
      });
    };
    follow();
    window.addEventListener("scroll", follow, true);
    window.addEventListener("resize", follow);
    window.visualViewport?.addEventListener("resize", follow);
    return () => {
      window.removeEventListener("scroll", follow, true);
      window.removeEventListener("resize", follow);
      window.visualViewport?.removeEventListener("resize", follow);
    };
  }, [showing]);

  const pick = ({ key: _, detail: __, ...found }: Found) => {
    setQuery(null);
    setOpen(false);
    setResults(null);
    input.current?.blur();
    onLocationSelect(found);
  };

  return (
    <div ref={wrapper} className="relative">
      <input
        ref={input}
        id={id}
        type="text"
        role="combobox"
        aria-expanded={showing}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-label={id ? undefined : placeholder}
        autoComplete="off"
        enterKeyHint="search"
        value={query ?? value}
        placeholder={placeholder}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onFocus={(event) => {
          setOpen(true);
          event.target.select();
        }}
        // What you typed but didn't pick isn't a place.
        onBlur={() => {
          setOpen(false);
          setQuery(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            if (showing && results?.[active]) pick(results[active]);
          } else if (event.key === "Escape" && showing) {
            event.stopPropagation();
            setOpen(false);
          } else if (
            results?.length &&
            (event.key === "ArrowDown" || event.key === "ArrowUp")
          ) {
            event.preventDefault();
            const step = event.key === "ArrowDown" ? 1 : -1;
            setActive((active + step + results.length) % results.length);
          }
        }}
        className="h-12 w-full rounded-ctl border-2 border-transparent bg-raised pl-3.5 pr-11 text-base font-medium text-ink transition-colors placeholder:text-ink-3 sm:text-[15px]"
      />
      <span className="absolute inset-y-0 right-1 flex items-center">
        {loading ? (
          <LoadingSpinner size="sm" className="mr-2" />
        ) : value && onClear && query === null ? (
          <button
            type="button"
            aria-label="Remove the place"
            onClick={onClear}
            className="flex size-10 items-center justify-center rounded-full text-ink-3 hover:text-ink"
          >
            <IconX size={18} stroke={2.5} />
          </button>
        ) : null}
      </span>

      {showing
        ? createPortal(
            <div
              id={listId}
              role="listbox"
              className="menu animate-pop fixed z-[9999] origin-top overflow-y-auto overscroll-contain rounded-panel bg-raised p-1.5 shadow-2xl [--from-tilt:-1deg]"
              style={{
                top: place.top,
                left: place.left,
                width: place.width,
                maxHeight: place.max,
              }}
            >
              {results?.map((found, i) => (
                <button
                  key={found.key}
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  tabIndex={-1}
                  // Before the field loses focus and closes this.
                  onPointerDown={(event) => event.preventDefault()}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => pick(found)}
                  onPointerMove={() => setActive(i)}
                  className={cn(
                    "flex w-full items-start gap-2.5 rounded-ctl px-3 py-2.5 text-left",
                    i === active && "bg-hover",
                  )}
                >
                  <IconMapPinFilled
                    size={18}
                    className="mt-0.5 shrink-0 text-ink-3"
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-semibold text-ink">
                      {found.displayName}
                    </span>
                    <span className="block truncate text-[13px] text-ink-2">
                      {found.detail}
                    </span>
                  </span>
                </button>
              ))}
              {failed || results?.length === 0 ? (
                <p className="px-3 py-2.5 text-sm text-ink-2">
                  {failed
                    ? "The search isn't working right now. Try again in a bit."
                    : "Can't find that. Try the city, or paste coordinates."}
                </p>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
