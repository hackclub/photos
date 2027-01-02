"use client";

import {
  IconArrowsSort,
  IconCheck,
  IconMinus,
  IconPlus,
} from "@tabler/icons-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  getTimeline,
  type LibraryScope,
  type TimelineMonth,
} from "@/features/gallery/actions";
import LoadingSpinner from "@/components/ui/loading-spinner";
import { SORT_LABELS, type SortKey } from "@/features/search/filters";
import { PHOTO_SIZES, usePhotoSize } from "@/features/gallery/lib/photo-size";

/** The top bar leaves room here for the tools of the gallery on screen. */
export const VIEW_TOOLS_ID = "view-tools";

const monthName = new Intl.DateTimeFormat("en-US", {
  month: "short",
  timeZone: "UTC",
});

/** How the photos are ordered, and a way to go straight to a month. */
export function ViewMenu({
  sort,
  order,
  onChange,
  scope,
  source,
  canJump,
  jumped,
  onJump,
  onResize,
}: {
  sort: SortKey;
  order: "desc" | "asc";
  onChange: (sort: SortKey, order: "desc" | "asc") => void;
  scope: LibraryScope;
  source: "taken" | "uploaded";
  canJump: boolean;
  jumped: boolean;
  onJump: (month: string | null) => Promise<void>;
  /** One step bigger (1) or smaller (-1). */
  onResize: (step: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const size = usePhotoSize();
  const [months, setMonths] = useState<TimelineMonth[] | null>(null);
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const key = JSON.stringify([scope, source]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: scope is tracked through key
  useEffect(() => {
    if (!open || !canJump) return;
    let cancelled = false;
    setFailed(false);
    getTimeline(scope, source)
      .then((list) => !cancelled && setMonths(list))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [open, key, canJump]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", onEscape);
    return () => {
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("keydown", onEscape);
    };
  }, [open]);

  const years = useMemo(() => {
    const map = new Map<string, TimelineMonth[]>();
    for (const entry of months ?? []) {
      const year = entry.month.slice(0, 4);
      map.set(year, [...(map.get(year) ?? []), entry]);
    }
    return [...map];
  }, [months]);

  const option =
    "flex w-full items-center justify-between rounded-ctl px-3 py-2 text-[15px] font-medium text-ink hover:bg-hover";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        title="Sort, size and date"
        aria-label="Sort, size and date"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex size-10 items-center justify-center rounded-full text-ink-2 transition-colors hover:bg-raised hover:text-ink aria-expanded:bg-raised aria-expanded:text-ink"
      >
        <IconArrowsSort size={21} stroke={2} />
      </button>
      {open ? (
        <div className="menu animate-pop absolute right-0 top-12 z-50 max-h-[calc(100dvh-6rem)] w-72 origin-top-right overflow-y-auto rounded-panel bg-raised p-2 shadow-[0_24px_60px_-8px_rgb(0_0_0/0.85)] max-sm:-right-12">
          <div className="mb-1 flex items-center border-b border-line pb-1 pl-3">
            <span className="mr-auto text-[15px] font-medium text-ink">
              Photo size
            </span>
            {[-1, 1].map((step) => (
              <button
                key={step}
                type="button"
                aria-label={step < 0 ? "Smaller photos" : "Bigger photos"}
                disabled={!PHOTO_SIZES[size + step]}
                onClick={() => onResize(step)}
                className="flex size-10 items-center justify-center rounded-full text-ink hover:bg-hover jiggly:active:scale-90 disabled:opacity-30"
              >
                {step < 0 ? (
                  <IconMinus size={19} stroke={2.5} />
                ) : (
                  <IconPlus size={19} stroke={2.5} />
                )}
              </button>
            ))}
          </div>
          {(Object.keys(SORT_LABELS) as SortKey[]).map((value) => (
            <button
              type="button"
              key={value}
              onClick={() => onChange(value, "desc")}
              className={option}
            >
              {SORT_LABELS[value]}
              {value === sort ? <IconCheck size={17} stroke={3} /> : null}
            </button>
          ))}
          {sort !== "likes" ? (
            <div className="mt-1 border-t border-line pt-1">
              {(["desc", "asc"] as const).map((direction) => (
                <button
                  type="button"
                  key={direction}
                  onClick={() => onChange(sort, direction)}
                  className={option}
                >
                  {direction === "desc" ? "Newest first" : "Oldest first"}
                  {direction === order ? (
                    <IconCheck size={17} stroke={3} />
                  ) : null}
                </button>
              ))}
            </div>
          ) : null}
          {canJump ? (
            <div className="mt-1 border-t border-line px-3 pb-2 pt-3">
              <div className="flex items-center justify-between">
                <p className="text-[15px] font-semibold text-ink">
                  Jump to date
                </p>
                {jumped ? (
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      void onJump(null);
                    }}
                    className="text-sm font-semibold text-ink-2 hover:text-ink"
                  >
                    Back to newest
                  </button>
                ) : null}
              </div>
              {failed ? (
                <p className="mt-2 text-sm text-ink-2">
                  Couldn't load dates. Close this and try again.
                </p>
              ) : !months ? (
                <div className="flex justify-center py-3">
                  <LoadingSpinner />
                </div>
              ) : (
                years.map(([year, list]) => (
                  <section key={year} className="mt-3">
                    <h3 className="text-sm font-medium text-ink-2">{year}</h3>
                    <ul className="-mx-2 mt-0.5 grid grid-cols-4">
                      {list.map(({ month, count }) => (
                        <li key={month}>
                          <button
                            type="button"
                            title={`${count} ${count === 1 ? "photo" : "photos"}`}
                            onClick={() => {
                              setOpen(false);
                              void onJump(month);
                            }}
                            className="h-9 w-full rounded-ctl text-sm font-medium text-ink hover:bg-hover"
                          >
                            {monthName.format(
                              new Date(`${month}-01T00:00:00Z`),
                            )}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))
              )}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
