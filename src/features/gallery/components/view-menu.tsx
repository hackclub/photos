"use client";

import { IconArrowsSort, IconMinus, IconPlus } from "@tabler/icons-react";
import { IconButton } from "@/components/ui/button";
import { MenuItem, MenuOption, Popover } from "@/components/ui/menu";
import { Spinner } from "@/components/ui/spinner";
import { PHOTO_SIZES, usePhotoSize } from "@/features/gallery/lib/photo-size";
import type { useLibrary } from "@/features/gallery/lib/use-library";
import { useQuery } from "@/hooks/use-query";
import type { LibraryScope, SortKey } from "@/lib/library-filters";

/** The top bar leaves room here for the tools of the gallery on screen. */
export const VIEW_TOOLS_ID = "view-tools";
const SORT_LABELS: Record<SortKey, string> = {
  taken: "Date taken",
  uploaded: "Date uploaded",
  likes: "Most liked",
};
const ORDERS = { desc: "Newest first", asc: "Oldest first" } as const;
const monthName = new Intl.DateTimeFormat("en-US", {
  month: "short",
  timeZone: "UTC",
});

/** How the photos are ordered, how big they are, and a way to a month. */
export function ViewMenu({
  library: { view, restart, jump, jumped },
  scope,
  canJump,
  onResize,
}: {
  library: ReturnType<typeof useLibrary>;
  scope: LibraryScope;
  canJump: boolean;
  /** One step bigger (1) or smaller (-1). */
  onResize: (step: number) => void;
}) {
  const size = usePhotoSize();
  return (
    <Popover
      label="Sort, size and date"
      trigger={<IconArrowsSort size={21} stroke={2} />}
      className="w-72"
    >
      <div className="mb-1 flex items-center border-b border-line pb-1 pl-3">
        <span className="mr-auto text-[15px] font-medium text-ink">
          Photo size
        </span>
        <IconButton
          label="Smaller photos"
          disabled={!PHOTO_SIZES[size - 1]}
          onClick={() => onResize(-1)}
          className="text-ink hover:bg-hover"
        >
          <IconMinus size={19} stroke={2.5} />
        </IconButton>
        <IconButton
          label="Bigger photos"
          disabled={!PHOTO_SIZES[size + 1]}
          onClick={() => onResize(1)}
          className="text-ink hover:bg-hover"
        >
          <IconPlus size={19} stroke={2.5} />
        </IconButton>
      </div>
      {(Object.keys(SORT_LABELS) as SortKey[]).map((sort) => (
        <MenuOption
          key={sort}
          checked={sort === view.sort}
          onClick={() => restart({ ...view, sort, order: "desc" })}
        >
          {SORT_LABELS[sort]}
        </MenuOption>
      ))}
      {view.sort === "likes" ? null : (
        <div className="mt-1 border-t border-line pt-1">
          {(["desc", "asc"] as const).map((order) => (
            <MenuOption
              key={order}
              checked={order === view.order}
              onClick={() => restart({ ...view, order })}
            >
              {ORDERS[order]}
            </MenuOption>
          ))}
        </div>
      )}
      {canJump ? (
        <Months
          scope={scope}
          by={view.sort === "uploaded" ? "uploaded" : "taken"}
          jumped={jumped}
          onJump={jump}
        />
      ) : null}
    </Popover>
  );
}

function Months({
  scope,
  by,
  jumped,
  onJump,
}: {
  scope: LibraryScope;
  by: "taken" | "uploaded";
  jumped: boolean;
  onJump: (month: string | null) => void;
}) {
  const { data, error } = useQuery("timeline", { scope, by });
  const years = Map.groupBy(data ?? [], ({ month }) => month.slice(0, 4));
  return (
    <div className="mt-1 border-t border-line px-3 pb-2 pt-3">
      <div className="flex items-center justify-between">
        <p className="text-[15px] font-semibold text-ink">Jump to date</p>
        {jumped ? (
          <MenuItem
            onClick={() => onJump(null)}
            className="w-auto py-0 text-sm text-ink-2 hover:bg-transparent hover:text-ink"
          >
            Back to newest
          </MenuItem>
        ) : null}
      </div>
      {error ? (
        <p className="mt-2 text-sm text-ink-2">
          Couldn't load dates. Close this and try again.
        </p>
      ) : null}
      {data || error ? null : (
        <div className="flex justify-center py-3">
          <Spinner />
        </div>
      )}
      {[...years].map(([year, months]) => (
        <section key={year} className="mt-3">
          <h3 className="text-sm font-medium text-ink-2">{year}</h3>
          <div className="-mx-2 mt-0.5 grid grid-cols-4">
            {months.map(({ month, count }) => (
              <MenuItem
                key={month}
                title={`${count} ${count === 1 ? "photo" : "photos"}`}
                onClick={() => onJump(month)}
                className="h-9 justify-center px-0 py-0 text-sm font-medium"
              >
                {monthName.format(new Date(`${month}-01T00:00:00Z`))}
              </MenuItem>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
