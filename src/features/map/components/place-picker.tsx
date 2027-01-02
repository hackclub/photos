"use client";

import { IconMapPinFilled } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { Combobox } from "@/components/ui/combobox";
import { findPlaces, type Place } from "@/features/map/lib/places";
import { useDebounced } from "@/hooks/use-debounced";

const SHORTEST = 3;

/** Type a place, pick it from the list. Coordinates work too. */
export function PlacePicker({
  value,
  onPick,
  onClear,
  placeholder = "A city, a school, an address",
}: {
  /** The place that's picked already. */
  value?: string;
  onPick: (place: Place) => void;
  onClear?: () => void;
  placeholder?: string;
}) {
  const [text, setText] = useState("");
  const wanted = useDebounced(text.trim(), 500);
  const [found, setFound] = useState<{
    text: string;
    places: Place[] | null;
  } | null>(null);
  useEffect(() => {
    if (wanted.length < SHORTEST) return;
    const stop = new AbortController();
    findPlaces(wanted, stop.signal).then(
      (places) => setFound({ text: wanted, places }),
      () => !stop.signal.aborted && setFound({ text: wanted, places: null }),
    );
    return () => stop.abort();
  }, [wanted]);

  const isLongEnough = text.trim().length >= SHORTEST;
  const isCurrent = found?.text === text.trim();
  return (
    <Combobox
      text={text}
      onText={setText}
      value={value}
      items={isLongEnough ? (found?.places ?? null) : null}
      itemKey={(place) => `${place.lat},${place.lng},${place.detail}`}
      onPick={onPick}
      onClear={onClear}
      loading={isLongEnough && !isCurrent}
      message={
        !isLongEnough || !isCurrent
          ? null
          : found.places
            ? "Can't find that. Try the city, or paste coordinates."
            : "The search isn't working right now. Try again in a bit."
      }
      placeholder={placeholder}
      renderItem={(place) => (
        <>
          <IconMapPinFilled size={18} className="shrink-0 text-ink-3" />
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-semibold text-ink">
              {place.name}
            </span>
            <span className="block truncate text-[13px] text-ink-2">
              {place.detail}
            </span>
          </span>
        </>
      )}
    />
  );
}
