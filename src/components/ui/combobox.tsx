"use client";

import { IconX } from "@tabler/icons-react";
import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useAnchored } from "@/hooks/use-anchored";
import { cn } from "@/lib/cn";
import { IconButton } from "./button";
import { control } from "./field";
import { Spinner } from "./spinner";

/**
 * Type, then pick from what comes up. Whoever uses it does the looking up;
 * `null` items means there's nothing to show yet.
 */
export function Combobox<T>({
  text,
  onText,
  value = "",
  items,
  itemKey,
  renderItem,
  onPick,
  onClear,
  loading,
  message,
  placeholder,
  disabled,
  autoFocus,
  icon,
  className,
}: {
  text: string;
  onText: (text: string) => void;
  /** What's picked already; shown until you type something else. */
  value?: string;
  items: readonly T[] | null;
  itemKey: (item: T) => string;
  renderItem: (item: T) => ReactNode;
  onPick: (item: T) => void;
  onClear?: () => void;
  loading?: boolean;
  /** Instead of results: nothing found, or it broke. */
  message?: ReactNode;
  placeholder: string;
  disabled?: boolean;
  autoFocus?: boolean;
  icon?: ReactNode;
  className?: string;
}) {
  const id = useId();
  const anchorName = `--combo-${id.replace(/\W/g, "")}`;
  const anchor = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [typing, setTyping] = useState(false);
  const [active, setActive] = useState(0);
  const showing = typing && Boolean(items?.length || message);
  useAnchored(anchor, list, showing);

  useLayoutEffect(() => {
    list.current?.togglePopover(showing);
  }, [showing]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: new results start at the top
  useEffect(() => setActive(0), [items]);

  const stop = () => {
    setTyping(false);
    onText("");
  };
  const pick = (item: T) => {
    stop();
    onPick(item);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      // Never sends the form it's in.
      event.preventDefault();
      const item = showing && items?.[active];
      if (item) pick(item);
    } else if (event.key === "Escape" && showing) {
      event.preventDefault();
      event.stopPropagation();
      setTyping(false);
    } else if (
      items?.length &&
      (event.key === "ArrowDown" || event.key === "ArrowUp")
    ) {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((active + step + items.length) % items.length);
    }
  };

  return (
    <div
      ref={anchor}
      style={{ anchorName }}
      className={cn("relative", className)}
    >
      {icon ? (
        <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-ink-3">
          {icon}
        </span>
      ) : null}
      <input
        type="text"
        role="combobox"
        aria-expanded={showing}
        aria-controls={id}
        aria-autocomplete="list"
        aria-activedescendant={showing ? `${id}-${active}` : undefined}
        aria-label={placeholder}
        autoComplete="off"
        enterKeyHint="search"
        disabled={disabled}
        data-autofocus={autoFocus || undefined}
        placeholder={placeholder}
        value={typing ? text : value}
        onChange={(event) => {
          setTyping(true);
          onText(event.target.value);
        }}
        onFocus={(event) => event.target.select()}
        // What you typed but didn't pick doesn't count.
        onBlur={stop}
        onKeyDown={onKeyDown}
        className={cn(control, "pr-11", icon ? "pl-10" : "")}
      />
      <span className="absolute inset-y-0 right-1 flex items-center">
        {loading ? (
          <Spinner size="sm" className="mr-2" />
        ) : value && onClear && !typing ? (
          <IconButton label="Clear" onClick={onClear}>
            <IconX size={18} stroke={2.5} />
          </IconButton>
        ) : null}
      </span>
      <div
        ref={list}
        id={id}
        popover="manual"
        role="listbox"
        aria-label={placeholder}
        style={{ positionAnchor: anchorName }}
        className="popover menu animate-pop max-h-80 w-[max(17.5rem,anchor-size(width))] max-w-[calc(100vw-1.5rem)] overflow-y-auto overscroll-contain rounded-panel bg-raised p-1.5 shadow-2xl [--from-tilt:-1deg]"
      >
        {showing
          ? items?.map((item, index) => (
              <button
                key={itemKey(item)}
                id={`${id}-${index}`}
                type="button"
                role="option"
                aria-selected={index === active}
                tabIndex={-1}
                // Before the field loses focus and closes this.
                onPointerDown={(event) => event.preventDefault()}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => pick(item)}
                onPointerMove={() => setActive(index)}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-ctl px-3 py-2.5 text-left",
                  index === active && "bg-hover",
                )}
              >
                {renderItem(item)}
              </button>
            ))
          : null}
        {showing && !items?.length ? (
          <p className="px-3 py-2.5 text-sm text-ink-2">{message}</p>
        ) : null}
      </div>
    </div>
  );
}
