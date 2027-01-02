"use client";

import { IconSearch, IconUpload, IconUserFilled } from "@tabler/icons-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  type MouseEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { moved, scrolling } from "@/components/motion/flights";
import { shock } from "@/components/motion/physics";
import { useAlive } from "@/components/motion/use-alive";
import { useStretch } from "@/components/motion/use-stretch";
import { BrandWordmark } from "@/components/ui/brand-wordmark";
import { Button, ButtonLink } from "@/components/ui/button";
import { VIEW_TOOLS_ID } from "@/features/gallery/components/view-menu";
import { CommandSearch } from "@/features/search/components/command-search";
import { pickAndUpload } from "@/features/uploads/lib/pick";
import { cn } from "@/lib/cn";
import { AccountMenu } from "./account-menu";
import { IntentLink } from "./intent-link";
import { isIn, NAV, profileOf } from "./nav";
import { useReadingMode } from "./use-reading-mode";
import { useViewer } from "./viewer-provider";

/** ⌘K anywhere, or / when you aren't typing. */
function useSearchKeys(toggle: (open?: boolean) => void) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const isTyping = target.closest("input, textarea, [contenteditable]");
      const chord =
        (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k";
      if (!chord && (event.key !== "/" || isTyping)) return;
      event.preventDefault();
      toggle(chord ? undefined : true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const viewer = useViewer();
  const router = useRouter();
  const [searching, setSearching] = useState(false);
  // On the results page the search field holds what you searched for.
  const params = useSearchParams();
  const query = pathname.startsWith("/search") ? (params.get("q") ?? "") : "";

  useReadingMode();
  useAlive();
  const main = useRef<HTMLElement>(null);
  useLayoutEffect(() => moved(pathname, main.current), [pathname]);
  useSearchKeys((open) => setSearching((now) => open ?? !now));

  // The marker leaves for the new tab the moment you press it, not when the
  // page arrives.
  const [heading, setHeading] = useState<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on arrival
  useEffect(() => setHeading(null), [pathname]);
  const current = heading ?? pathname;
  const go = (href: string) => (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    setHeading(href);
    if (href !== pathname) return;
    // Already here: back to the top, and give the table a knock.
    window.scrollTo({ top: 0, behavior: scrolling() });
    shock({ x: event.clientX, y: event.clientY }, 2);
  };
  const upload = () =>
    viewer ? void pickAndUpload() : router.push("/auth/signin");

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="app-bar sticky top-0 z-40 bg-canvas pt-(--safe-top)">
        <div className="relative flex h-(--bar) items-center gap-2 px-3 sm:gap-3 sm:px-4">
          <Link
            href="/"
            aria-label="Hack Club Photos, home"
            onClick={go("/")}
            className="wordmark-link shrink-0"
          >
            <BrandWordmark
              decorative
              className="wordmark w-[76px] md:w-[92px]"
            />
          </Link>
          <Tabs current={current} go={go} />
          <button
            type="button"
            onClick={() => setSearching(true)}
            className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-full bg-surface px-4 text-left text-[15px] text-ink-2 transition-colors hover:bg-raised hover:text-ink xl:absolute xl:left-1/2 xl:w-[min(34rem,30vw)] xl:flex-none xl:-translate-x-1/2"
          >
            <IconSearch size={18} stroke={2.25} className="shrink-0" />
            <span
              className={cn(
                "min-w-0 flex-1 truncate",
                query && "font-semibold text-ink",
              )}
            >
              {query || (
                <>
                  Search
                  <span className="hidden lg:inline">
                    {" "}
                    photos, albums, people
                  </span>
                </>
              )}
            </span>
            <kbd className="hidden font-sans text-[13px] font-bold text-ink-3 lg:block">
              ⌘K
            </kbd>
          </button>
          <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
            <div id={VIEW_TOOLS_ID} className="flex items-center" />
            {viewer ? (
              <Button onClick={upload} className="max-md:hidden">
                <IconUpload size={18} stroke={2.25} />
                Upload
              </Button>
            ) : (
              <ButtonLink href="/auth/signin">Sign in</ButtonLink>
            )}
            <AccountMenu />
          </div>
        </div>
      </header>

      <main
        ref={main}
        className="flex-1 overflow-x-clip pb-[calc(4rem+var(--safe-bottom))] md:pb-2"
      >
        {children}
      </main>

      {/* Phones: the same places, in thumb reach. */}
      <nav
        aria-label="Primary"
        className="tab-bar fixed inset-x-0 bottom-0 z-40 grid h-[calc(3.5rem+var(--safe-bottom))] grid-cols-5 bg-canvas px-2 pb-(--safe-bottom) md:hidden"
      >
        {[
          NAV[0],
          NAV[1],
          null,
          NAV[2],
          {
            href: viewer ? profileOf(viewer) : "/auth/signin",
            label: viewer ? "You" : "Sign in",
            icon: IconUserFilled,
          },
        ].map((tab) =>
          tab ? (
            <IntentLink
              key={tab.label}
              href={tab.href}
              onClick={go(tab.href)}
              aria-current={isIn(tab.href, current) ? "page" : undefined}
              className={TAB}
            >
              <tab.icon size={22} />
              {tab.label}
            </IntentLink>
          ) : (
            <button key="upload" type="button" onClick={upload} className={TAB}>
              <IconUpload size={22} stroke={2.25} />
              Upload
            </button>
          ),
        )}
      </nav>

      {searching ? (
        <CommandSearch initial={query} onClose={() => setSearching(false)} />
      ) : null}
    </div>
  );
}

const TAB =
  "flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-ink-3 transition-colors aria-[current]:text-ink";

/** The line under it runs to the tab you press. */
function Tabs({
  current,
  go,
}: {
  current: string;
  go: (href: string) => (event: MouseEvent) => void;
}) {
  const active = NAV.findIndex((tab) => isIn(tab.href, current));
  const tabs = useRef<HTMLElement>(null);
  const marker = useRef<HTMLSpanElement>(null);
  const [line, setLine] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const tab = tabs.current?.children[active] as HTMLElement | undefined;
    setLine(
      active >= 0 && tab?.offsetWidth
        ? { x: tab.offsetLeft + 12, w: tab.offsetWidth - 24 }
        : null,
    );
  }, [active]);
  useStretch(marker, line);
  return (
    <nav
      aria-label="Primary"
      ref={tabs}
      className="relative ml-1 hidden shrink-0 md:flex"
    >
      {NAV.map((tab, index) => (
        <IntentLink
          key={tab.href}
          href={tab.href}
          onClick={go(tab.href)}
          aria-current={index === active ? "page" : undefined}
          className="flex h-10 items-center px-3 text-[15px] font-semibold text-ink-3 transition-colors hover:text-ink aria-[current]:text-ink"
        >
          {tab.label}
        </IntentLink>
      ))}
      <span
        ref={marker}
        aria-hidden="true"
        className="absolute bottom-0.5 h-[3px] rounded-full bg-ink transition-opacity duration-200"
        style={{ opacity: line ? 1 : 0, left: line?.x, width: line?.w }}
      />
    </nav>
  );
}
