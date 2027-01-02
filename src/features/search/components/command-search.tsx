"use client";

import {
  IconAlbum,
  IconCalendar,
  IconCamera,
  IconClock,
  IconCrop,
  IconFolder,
  IconFolderFilled,
  IconHeart,
  IconLibraryFilled,
  IconMapPin,
  IconPhoto,
  IconSearch,
  IconUpload,
  IconUser,
  IconX,
} from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import { type KeyboardEvent, type ReactNode, useRef, useState } from "react";
import { profileOf } from "@/components/layout/nav";
import { Avatar } from "@/components/ui/avatar";
import { Modal } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { Photo } from "@/features/gallery/components/photo";
import {
  complete,
  type Option,
  optionsFor,
  remoteKind,
  spotAt,
} from "@/features/search/lib/complete";
import {
  type OperatorKey,
  parseQuery,
} from "@/features/search/lib/query-language";
import { useRecentSearches } from "@/features/search/lib/use-recent-searches";
import { useDebounced } from "@/hooks/use-debounced";
import { useQuery } from "@/hooks/use-query";
import { cn } from "@/lib/cn";
import type { QueryOutput } from "@/lib/query";

export function CommandSearch({
  initial = "",
  onClose,
}: {
  initial?: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(initial);
  const [caret, setCaret] = useState(initial.length);
  const [active, setActive] = useState(-1);
  const { recent, remember, forget } = useRecentSearches();

  const spot = spotAt(value, caret);
  const wantsDay = spot.operator ? DAYS.includes(spot.operator.key) : false;
  const kind = remoteKind(spot);
  const partial = useDebounced(spot.partial, 120);
  const { data: remote } = useQuery("suggest", kind && { kind, text: partial });
  const options = optionsFor(value, spot, (kind && remote) || [], recent);

  const go = (href: string) => {
    onClose();
    router.push(href);
  };
  const search = (query: string) => {
    if (!query.trim()) return;
    remember(query.trim());
    go(`/search?${new URLSearchParams({ q: query.trim() })}`);
  };
  const write = (text: string, at: number) => {
    setValue(text);
    setCaret(at);
    setActive(-1);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(at, at);
    });
  };
  const choose = (option: Option) => {
    if (option.kind === "recent") return search(option.query);
    const next = complete(value, spot, option);
    write(next.text, next.caret);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault();
      if (options[active]) choose(options[active]);
      else search(value);
    } else if (options.length === 0) return;
    else if (event.key === "Tab") {
      event.preventDefault();
      choose(options[Math.max(0, active)]);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive(Math.min(options.length - 1, Math.max(-1, active + step)));
    }
  };

  return (
    <Modal
      onClose={onClose}
      aria-label="Search photos, albums, and people"
      className="items-start p-2 sm:p-3"
    >
      <div className="search-sheet max-h-[calc(100dvh-1.5rem)] w-full max-w-2xl overflow-y-auto rounded-[28px] bg-raised shadow-2xl">
        <div className="flex h-16 items-center gap-3 px-5">
          <IconSearch size={23} stroke={2.25} className="shrink-0" />
          <input
            ref={input}
            data-autofocus
            value={value}
            spellCheck={false}
            autoComplete="off"
            enterKeyHint="search"
            aria-label="Search"
            placeholder="Search photos, albums, people"
            onChange={({ target }) => {
              setValue(target.value);
              setCaret(target.selectionStart ?? target.value.length);
              setActive(-1);
            }}
            onSelect={({ currentTarget }) =>
              setCaret(currentTarget.selectionStart ?? value.length)
            }
            onKeyDown={onKeyDown}
            className="h-full min-w-0 flex-1 bg-transparent text-lg font-medium text-ink placeholder:text-ink-3"
          />
          {value ? (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => write("", 0)}
              className="text-ink-3 hover:text-ink"
            >
              <IconX size={19} stroke={2.5} />
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="-mr-2 h-10 shrink-0 px-2 text-[13px] font-bold text-ink-3 hover:text-ink"
          >
            <span className="md:hidden">Cancel</span>
            <span className="max-md:hidden">esc</span>
          </button>
        </div>
        {wantsDay ? (
          <label className="flex items-center gap-3 border-t border-line px-5 py-3 text-[15px]">
            <IconCalendar size={18} stroke={2} className="text-ink-3" />
            <span className="flex-1">Pick a day</span>
            <input
              type="date"
              className="h-10 rounded-ctl bg-hover px-3 text-ink"
              onChange={({ target }) => {
                const key = spot.operator?.key;
                if (!key || !target.value) return;
                const suggestion = { value: target.value, label: target.value };
                choose({ kind: "value", key, suggestion });
              }}
            />
          </label>
        ) : null}
        {options.length > 0 ? (
          <Options
            options={options}
            active={active}
            onActive={setActive}
            onChoose={choose}
            onForget={forget}
          />
        ) : value.trim() && !(wantsDay && !spot.partial) ? (
          <Results query={value.trim()} onSearch={search} onGo={go} />
        ) : null}
      </div>
    </Modal>
  );
}

const FILTER_ICONS: Record<OperatorKey, typeof IconAlbum> = {
  from: IconUpload,
  with: IconUser,
  in: IconAlbum,
  folder: IconFolder,
  after: IconCalendar,
  before: IconCalendar,
  on: IconCalendar,
  during: IconCalendar,
  has: IconMapPin,
  is: IconHeart,
  type: IconPhoto,
  camera: IconCamera,
  orientation: IconCrop,
};
/** These take a day, and nobody should have to type one. */
const DAYS: readonly string[] = ["on", "after", "before"];

const ROW = "flex w-full items-center gap-3 px-4 py-2 text-left";

function Options({
  options,
  active,
  onActive,
  onChoose,
  onForget,
}: {
  options: Option[];
  active: number;
  onActive: (index: number) => void;
  onChoose: (option: Option) => void;
  onForget: () => void;
}) {
  const filtersFrom = options.findIndex((one) => one.kind === "operator");
  const isIdle = filtersFrom > 0 || options.length > 12;
  return (
    <div className="border-t border-line">
      <ul className="max-h-[22rem] overflow-y-auto py-1">
        {options.map((option, index) => (
          <li key={keyOf(option)}>
            {index === 0 && option.kind === "recent" ? (
              <div className="lettering flex items-center justify-between px-4 pb-1 pt-2 text-base">
                Recent
                <button
                  type="button"
                  onClick={onForget}
                  className="font-sans text-[13px] font-bold text-ink-3 hover:text-ink"
                >
                  Clear
                </button>
              </div>
            ) : null}
            {isIdle && index === filtersFrom ? (
              <p className="lettering px-4 pb-1 pt-3 text-base">Filters</p>
            ) : null}
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onMouseMove={() => onActive(index)}
              onClick={() => onChoose(option)}
              className={cn(ROW, index === active && "bg-hover")}
            >
              <OptionRow option={option} />
            </button>
          </li>
        ))}
      </ul>
      <p className="border-t border-line px-4 py-2 text-[13px] max-md:hidden text-ink-2 [&_kbd]:font-mono">
        <kbd>Tab</kbd> to complete · <kbd>↑↓</kbd> to move · <kbd>Enter</kbd> to
        search
      </p>
    </div>
  );
}

const keyOf = (option: Option) =>
  option.kind === "recent"
    ? `recent-${option.query}`
    : option.kind === "operator"
      ? option.operator.key
      : `${option.key}-${option.suggestion.value}`;

function OptionRow({ option }: { option: Option }) {
  if (option.kind === "recent") {
    return (
      <>
        <IconClock size={17} stroke={1.75} className="shrink-0 text-ink-3" />
        <span className="truncate text-sm">{option.query}</span>
      </>
    );
  }
  if (option.kind === "operator") {
    const { key, description, example } = option.operator;
    const Icon = FILTER_ICONS[key];
    return (
      <>
        <Icon size={18} stroke={2} className="shrink-0 text-ink-3" />
        <span className="min-w-0 flex-1 truncate text-[15px]">
          {description}
        </span>
        <code className="hidden shrink-0 font-mono text-[13px] text-ink-3 sm:block">
          {example}
        </code>
      </>
    );
  }
  const { key, suggestion } = option;
  const Icon = FILTER_ICONS[key];
  return (
    <>
      {suggestion.user ? (
        <Avatar user={suggestion.user} size="xs" className="size-6" />
      ) : (
        <Icon size={18} stroke={2} className="shrink-0 text-ink-3" />
      )}
      <span className="min-w-0 flex-1 truncate text-sm">
        {suggestion.label}
      </span>
      <span className="shrink-0 text-[13px] text-ink-2">{suggestion.hint}</span>
    </>
  );
}

type Entry = {
  kind: "Album" | "Folder" | "Person" | "Photo";
  id: string;
  label: string;
  hint?: string;
  href: string;
  picture: ReactNode;
};
const PICTURE = "flex size-10 shrink-0 items-center justify-center text-ink-2";

function toEntries(found: QueryOutput<"search">): Entry[] {
  return [
    ...found.albums.slice(0, 4).map(
      (album): Entry => ({
        kind: "Album",
        id: album.id,
        label: album.name,
        href: `/events/${album.slug}`,
        picture: (
          <span className={PICTURE}>
            <IconLibraryFilled size={22} />
          </span>
        ),
      }),
    ),
    ...found.folders.slice(0, 3).map(
      (folder): Entry => ({
        kind: "Folder",
        id: folder.id,
        label: folder.name,
        href: `/series/${folder.slug}`,
        picture: (
          <span className={PICTURE}>
            <IconFolderFilled size={22} />
          </span>
        ),
      }),
    ),
    ...found.people.slice(0, 4).map(
      (person): Entry => ({
        kind: "Person",
        id: person.id,
        label: person.name,
        hint: person.handle ? `@${person.handle}` : undefined,
        href: profileOf(person),
        picture: <Avatar user={person} />,
      }),
    ),
    ...found.photos.slice(0, 6).map(
      (photo): Entry => ({
        kind: "Photo",
        id: photo.id,
        label: photo.caption || photo.filename,
        hint: photo.event.name,
        href: `/events/${photo.event.slug}?photo=${photo.id}`,
        picture: (
          <Photo
            src={photo.thumbnailUrl}
            alt=""
            className="size-10 shrink-0 rounded-md"
          />
        ),
      }),
    ),
  ];
}

/** Found by the words alone. Operators only count on the results page. */
function Results({
  query,
  onSearch,
  onGo,
}: {
  query: string;
  onSearch: (query: string) => void;
  onGo: (href: string) => void;
}) {
  const { text } = parseQuery(query);
  const wanted = useDebounced(text, 160);
  const isLongEnough = text.length > 1 && wanted.length > 1;
  const { data, loading, error } = useQuery(
    "search",
    isLongEnough ? wanted : null,
  );
  const entries = isLongEnough && data ? toEntries(data) : [];
  return (
    <div className="max-h-[56vh] overflow-y-auto border-t border-line p-1.5">
      <button
        type="button"
        onClick={() => onSearch(query)}
        className="flex w-full items-center gap-3 rounded-ctl px-3 py-3 text-left text-[15px] hover:bg-hover"
      >
        <IconSearch size={19} stroke={2.75} className="mx-2.5" />
        <span className="min-w-0 flex-1 truncate">
          Search photos for <span className="font-medium">“{query}”</span>
        </span>
        <kbd className="font-sans text-[15px] font-bold text-ink-3">↵</kbd>
      </button>
      {entries.map((entry, index) => (
        <button
          key={`${entry.kind}-${entry.id}`}
          type="button"
          onClick={() => onGo(entry.href)}
          className="animate-roll flex w-full items-center gap-3 rounded-ctl px-3 py-2 text-left hover:bg-hover"
          style={{ animationDelay: `${index * 28}ms` }}
        >
          {entry.picture}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold">
              {entry.label}
            </span>
            {entry.hint ? (
              <span className="block truncate text-[13px] text-ink-2">
                {entry.hint}
              </span>
            ) : null}
          </span>
          <span className="text-[13px] text-ink-3">{entry.kind}</span>
        </button>
      ))}
      {loading && entries.length === 0 ? (
        <div className="flex justify-center px-3 py-4">
          <Spinner label="Searching…" />
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="px-3 py-4 text-sm text-ink-3">
          Search isn't working right now. Try again?
        </p>
      ) : null}
    </div>
  );
}
