"use client";

import {
  IconAlbum,
  IconClock,
  IconFolder,
  IconSearch,
  IconX,
} from "@tabler/icons-react";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type Suggestion, suggestSearch } from "@/features/gallery/actions";
import UserAvatar from "@/components/ui/user-avatar";
import { cn } from "@/lib/cn";
import {
  OPERATORS,
  type OperatorInfo,
  type OperatorKey,
  quoteIfNeeded,
  tokenize,
  unquote,
} from "@/features/search/query";

const RECENT_KEY = "photos.recentSearches";

function storedSearches(): string[] {
  try {
    const stored = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(stored) ? stored.slice(0, 8) : [];
  } catch {
    return [];
  }
}

function useRecentSearches() {
  // The box only ever appears in the browser, so its first frame has these.
  const [recent, setRecent] = useState(storedSearches);
  const remember = useCallback((query: string) => {
    const clean = query.trim();
    if (!clean) return;
    setRecent((prev) => {
      const next = [clean, ...prev.filter((item) => item !== clean)].slice(
        0,
        8,
      );
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);
  const clear = useCallback(() => {
    setRecent([]);
    try {
      localStorage.removeItem(RECENT_KEY);
    } catch {}
  }, []);
  return { recent, remember, clear };
}

type Option =
  | { id: string; kind: "operator"; operator: OperatorInfo }
  | {
      id: string;
      kind: "value";
      key: OperatorKey;
      value: string;
      label: string;
      hint?: string;
      suggestion?: Suggestion;
    }
  | { id: string; kind: "recent"; query: string };

/** Which token is the caret in, and what is it asking for? */
function analyze(input: string, caret: number) {
  const tokens = tokenize(input);
  const token = tokens.find((t) => caret >= t.start && caret <= t.end) ?? null;
  if (!token)
    return { token: null, key: null as OperatorKey | null, partial: "" };
  const colon = token.raw.indexOf(":");
  if (colon > 0) {
    const key = token.raw.slice(0, colon).toLowerCase();
    if (OPERATORS.some((operator) => operator.key === key)) {
      return {
        token,
        key: key as OperatorKey,
        partial: unquote(token.raw.slice(colon + 1)),
      };
    }
  }
  return { token, key: null, partial: token.raw };
}

export function SearchBox({
  value,
  onChange,
  onSubmit,
  onEscape,
  autoFocus,
  placeholder = "Search photos, albums, people",
  size = "md",
  idle,
  className,
  surface = "inline",
  trailing,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (value: string) => void;
  onEscape?: () => void;
  autoFocus?: boolean;
  placeholder?: string;
  size?: "md" | "lg";
  surface?: "inline" | "dialog";
  trailing?: ReactNode;
  /** Rendered under the input while no suggestion list is showing. */
  idle?: (ctx: { text: string }) => ReactNode;
  className?: string;
}) {
  const input = useRef<HTMLInputElement | null>(null);
  const [caret, setCaret] = useState(value.length);
  // A dialog opens with its list already there. Waiting for the focus event
  // would draw it empty first and then jump to full height.
  const dialog = surface === "dialog";
  const [focused, setFocused] = useState(dialog);
  const [active, setActive] = useState(-1);
  const [remote, setRemote] = useState<Suggestion[]>([]);
  const { recent, remember, clear } = useRecentSearches();

  const context = useMemo(() => analyze(value, caret), [value, caret]);

  // remote suggestions for from:/with:/in:/folder:
  useEffect(() => {
    const kind =
      context.key === "from" || context.key === "with"
        ? "person"
        : context.key === "in"
          ? "album"
          : context.key === "folder"
            ? "folder"
            : null;
    if (!kind || !focused) {
      setRemote([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      const found = await suggestSearch(kind, context.partial);
      if (!cancelled) setRemote(found);
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [context.key, context.partial, focused]);

  const options: Option[] = useMemo(() => {
    if (!focused) return [];
    // Empty box: recent searches, then every operator.
    if (!value.trim()) {
      return [
        ...recent.map((query, i) => ({
          id: `r${i}`,
          kind: "recent" as const,
          query,
        })),
        ...OPERATORS.map((operator) => ({
          id: `o-${operator.key}`,
          kind: "operator" as const,
          operator,
        })),
      ];
    }
    if (context.key) {
      const operator = OPERATORS.find((o) => o.key === context.key);
      const partial = context.partial.toLowerCase();
      const fixed = (operator?.values ?? [])
        .filter(
          (v) =>
            !partial ||
            v.value.startsWith(partial) ||
            v.label.toLowerCase().startsWith(partial),
        )
        .map((v) => ({
          id: `v-${context.key}-${v.value}`,
          kind: "value" as const,
          key: context.key as OperatorKey,
          value: v.value,
          label: v.label,
        }));
      const dynamic = remote.map((s) => ({
        id: `s-${context.key}-${s.value}`,
        kind: "value" as const,
        key: context.key as OperatorKey,
        value: s.value,
        label: s.label,
        hint: s.hint,
        suggestion: s,
      }));
      return [...dynamic, ...fixed];
    }
    // Typing something that might be an operator name.
    const word = (context.partial || "").toLowerCase();
    if (word.length >= 1 && !word.includes(" ")) {
      return OPERATORS.filter(
        (o) => o.key.startsWith(word) && o.key !== word,
      ).map((operator) => ({
        id: `o-${operator.key}`,
        kind: "operator" as const,
        operator,
      }));
    }
    return [];
  }, [focused, value, context, remote, recent]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset the highlight when the text or list changes
  useEffect(() => setActive(-1), [options.length, value]);

  const replaceToken = (text: string, trailingSpace = true) => {
    const start = context.token?.start ?? caret;
    const end = context.token?.end ?? caret;
    const next = `${value.slice(0, start)}${text}${trailingSpace ? " " : ""}${value.slice(end).replace(/^\s+/, "")}`;
    onChange(next);
    const position = start + text.length + (trailingSpace ? 1 : 0);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(position, position);
      setCaret(position);
    });
  };

  const choose = (option: Option) => {
    if (option.kind === "operator")
      replaceToken(`${option.operator.key}:`, false);
    else if (option.kind === "value") {
      replaceToken(`${option.key}:${quoteIfNeeded(option.value)}`);
    } else {
      onChange(option.query);
      remember(option.query);
      onSubmit(option.query);
    }
  };

  const submit = () => {
    const query = value.trim();
    if (!query) return;
    remember(query);
    onSubmit(query);
  };

  const showList = options.length > 0;
  const lg = size === "lg";

  return (
    <div className={cn("relative", className)}>
      <div
        className={cn(
          "flex items-center gap-3 px-4 transition-colors",
          surface === "dialog"
            ? "h-16 bg-transparent px-5"
            : cn(
                "rounded-full bg-raised ring-ink transition-shadow focus-within:bg-hover",
                lg ? "h-14" : "h-12",
              ),
        )}
      >
        <IconSearch
          size={lg ? 23 : 19}
          stroke={2.25}
          className="shrink-0 text-ink"
        />
        <input
          data-search-input
          ref={input}
          value={value}
          // biome-ignore lint/a11y/noAutofocus: the search surface exists to be typed into
          autoFocus={autoFocus}
          spellCheck={false}
          autoComplete="off"
          onChange={(event) => {
            onChange(event.target.value);
            setCaret(event.target.selectionStart ?? event.target.value.length);
          }}
          onSelect={(event) =>
            setCaret(
              (event.target as HTMLInputElement).selectionStart ?? value.length,
            )
          }
          onFocus={() => setFocused(true)}
          onBlur={() => {
            if (!dialog) setTimeout(() => setFocused(false), 120);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" && showList) {
              event.preventDefault();
              setActive((n) => Math.min(options.length - 1, n + 1));
            } else if (event.key === "ArrowUp" && showList) {
              event.preventDefault();
              setActive((n) => Math.max(-1, n - 1));
            } else if (event.key === "Tab" && showList) {
              event.preventDefault();
              choose(options[Math.max(0, active)]);
            } else if (event.key === "Enter") {
              event.preventDefault();
              if (active >= 0 && options[active]) choose(options[active]);
              else submit();
            } else if (event.key === "Escape") {
              if (showList && !dialog) setFocused(false);
              else onEscape?.();
            }
          }}
          placeholder={placeholder}
          className={cn(
            "h-full min-w-0 flex-1 bg-transparent text-ink placeholder:text-ink-3",
            lg ? "text-lg font-medium" : "text-[15px] font-medium",
          )}
        />
        {value ? (
          <button
            type="button"
            aria-label="Clear search"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              onChange("");
              input.current?.focus();
            }}
            className="text-ink-3 hover:text-ink"
          >
            <IconX size={19} stroke={2.5} />
          </button>
        ) : null}
        {trailing}
      </div>

      {showList ? (
        <div
          className={
            surface === "dialog"
              ? "overflow-hidden border-t border-line"
              : "mt-2 overflow-hidden rounded-panel bg-raised shadow-2xl"
          }
        >
          <ul className="max-h-[22rem] overflow-y-auto py-1">
            {options.map((option, index) => (
              <li key={option.id}>
                {index === (value.trim() ? 0 : recent.length) &&
                option.kind === "operator" &&
                !value.trim() ? (
                  <p className="lettering px-4 pb-1 pt-3 text-base text-ink">
                    Filters
                  </p>
                ) : null}
                {index === 0 && option.kind === "recent" ? (
                  <div className="lettering flex items-center justify-between px-4 pb-1 pt-2 text-base text-ink">
                    Recent
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={clear}
                      className="font-sans text-[13px] font-bold text-ink-3 hover:text-ink"
                    >
                      Clear
                    </button>
                  </div>
                ) : null}
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseMove={() => setActive(index)}
                  onClick={() => choose(option)}
                  className={cn(
                    "flex w-full items-center gap-3 px-4 py-2 text-left",
                    index === active && "bg-hover",
                  )}
                >
                  <OptionRow option={option} />
                </button>
              </li>
            ))}
          </ul>
          <p className="border-t border-line px-4 py-2 text-[13px] text-ink-2">
            <kbd className="font-mono">Tab</kbd> to complete ·{" "}
            <kbd className="font-mono">↑↓</kbd> to move ·{" "}
            <kbd className="font-mono">Enter</kbd> to search
          </p>
        </div>
      ) : (
        idle?.({ text: value.trim() })
      )}
    </div>
  );
}

function OptionRow({ option }: { option: Option }) {
  if (option.kind === "recent") {
    return (
      <>
        <IconClock size={17} stroke={1.5} className="shrink-0 text-ink-3" />
        <span className="truncate text-sm text-ink">{option.query}</span>
      </>
    );
  }
  if (option.kind === "operator") {
    return (
      <>
        <code className="w-24 shrink-0 font-mono text-[13px] text-ink">
          {option.operator.key}:
        </code>
        <span className="min-w-0 flex-1 truncate text-sm text-ink-2">
          {option.operator.description}
        </span>
        <span className="hidden shrink-0 font-mono text-[13px] text-ink-2 sm:block">
          {option.operator.example}
        </span>
      </>
    );
  }
  const user = option.suggestion?.user;
  return (
    <>
      {user ? (
        <UserAvatar user={user} size="xs" className="!size-6" />
      ) : option.key === "in" ? (
        <IconAlbum size={17} stroke={1.5} className="shrink-0 text-ink-3" />
      ) : option.key === "folder" ? (
        <IconFolder size={17} stroke={1.5} className="shrink-0 text-ink-3" />
      ) : (
        <code className="shrink-0 font-mono text-[13px] text-ink-3">
          {option.key}:
        </code>
      )}
      <span className="min-w-0 flex-1 truncate text-sm text-ink">
        {option.label}
      </span>
      {option.hint ? (
        <span className="shrink-0 text-[13px] text-ink-2">{option.hint}</span>
      ) : null}
    </>
  );
}
