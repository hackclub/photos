"use client";

import {
  IconLayoutGridFilled,
  IconLibraryFilled,
  IconLogout,
  IconMapPinFilled,
  IconMenu2,
  IconSearch,
  IconSettingsFilled,
  IconShieldCheckFilled,
  IconTerminal2,
  IconUpload,
  IconUserFilled,
} from "@tabler/icons-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  useCallback,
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
import { buttonClass } from "@/components/ui/button-class";
import { JigglePicker } from "@/components/ui/jiggle-picker";
import UserAvatar from "@/components/ui/user-avatar";
import { VIEW_TOOLS_ID } from "@/features/gallery/components/view-menu";
import { CommandSearch } from "@/features/search/components/command-search";
import { pickAndUpload } from "@/features/uploads/lib/pick-files";
import { cn } from "@/lib/cn";
import { useAuth } from "./auth-provider";
import { IntentLink } from "./intent-link";
import { useReadingMode } from "./use-reading-mode";

type NavItem = {
  href: string;
  label: string;
  icon: typeof IconMapPinFilled;
  match: (pathname: string) => boolean;
};

const NAV: NavItem[] = [
  {
    href: "/",
    label: "Photos",
    icon: IconLayoutGridFilled,
    match: (p) => p === "/",
  },
  {
    href: "/events",
    label: "Albums",
    icon: IconLibraryFilled,
    match: (p) => p.startsWith("/events") || p.startsWith("/series"),
  },
  {
    href: "/map",
    label: "Map",
    icon: IconMapPinFilled,
    match: (p) => p.startsWith("/map"),
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "/";
  const { user } = useAuth();
  const [searchOpen, setSearchOpen] = useState(false);
  const router = useRouter();
  // On the results page the search field holds what you searched for.
  const params = useSearchParams();
  const query = pathname.startsWith("/search") ? (params.get("q") ?? "") : "";

  useReadingMode();
  useAlive();
  const main = useRef<HTMLElement>(null);
  useLayoutEffect(() => moved(pathname, main.current), [pathname]);

  // The marker leaves for the new tab the moment you click, not when the page
  // arrives. Any finished navigation hands control back to the URL.
  const [heading, setHeading] = useState<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on arrival
  useEffect(() => setHeading(null), [pathname]);
  const current = heading ?? pathname;
  const active = NAV.findIndex((item) => item.match(current));
  const tabs = useRef<HTMLElement>(null);
  const [line, setLine] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const tab = tabs.current?.children[active] as HTMLElement | undefined;
    if (active < 0 || !tab?.offsetWidth) return setLine(null);
    setLine({ x: tab.offsetLeft + 12, w: tab.offsetWidth - 24 });
  }, [active]);
  const marker = useRef<HTMLSpanElement>(null);
  useStretch(marker, line);
  const profile = user ? `/users/${user.handle || user.id}` : "/auth/signin";
  const go = (href: string) => (event: React.MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    setHeading(href);
    if (href !== pathname) return;
    // Already here: back to the top, and give the table a knock.
    window.scrollTo({ top: 0, behavior: scrolling() });
    shock({ x: event.clientX, y: event.clientY }, 2);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((open) => !open);
      } else if (
        event.key === "/" &&
        !(event.target as HTMLElement).closest(
          "input, textarea, [contenteditable=true]",
        )
      ) {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const startUpload = () => {
    if (user) void pickAndUpload();
    else router.push("/auth/signin");
  };

  const closeSearch = useCallback(() => setSearchOpen(false), []);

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
          <nav
            aria-label="Primary"
            ref={tabs}
            className="relative ml-1 hidden shrink-0 md:flex"
          >
            {NAV.map((item, index) => (
              <IntentLink
                key={item.href}
                href={item.href}
                onClick={go(item.href)}
                aria-current={index === active ? "page" : undefined}
                className={cn(
                  "flex h-10 items-center px-3 text-[15px] font-semibold transition-colors",
                  index === active ? "text-ink" : "text-ink-3 hover:text-ink",
                )}
              >
                {item.label}
              </IntentLink>
            ))}
            {/* Runs to the tab you press, before the page is even there. */}
            <span
              ref={marker}
              aria-hidden="true"
              className="absolute bottom-0.5 h-[3px] rounded-full bg-ink transition-opacity duration-200"
              style={{ opacity: line ? 1 : 0, left: line?.x, width: line?.w }}
            />
          </nav>
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-full bg-surface px-4 text-left text-[15px] text-ink-2 transition-colors hover:bg-raised hover:text-ink xl:absolute xl:left-1/2 xl:w-[min(34rem,30vw)] xl:flex-none xl:-translate-x-1/2"
          >
            <IconSearch size={18} stroke={2.25} className="shrink-0" />
            {query ? (
              <span className="min-w-0 flex-1 truncate font-semibold text-ink">
                {query}
              </span>
            ) : (
              <span className="min-w-0 flex-1 truncate">
                <span className="lg:hidden">Search</span>
                <span className="hidden lg:inline">
                  Search photos, albums, people
                </span>
              </span>
            )}
            <kbd className="hidden font-sans text-[13px] font-bold text-ink-3 lg:block">
              ⌘K
            </kbd>
          </button>
          <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
            <div id={VIEW_TOOLS_ID} className="flex items-center" />
            {user ? (
              <button
                type="button"
                onClick={startUpload}
                className={buttonClass("secondary", "md", "max-md:hidden")}
              >
                <IconUpload size={18} stroke={2.25} />
                Upload
              </button>
            ) : (
              <Link href="/auth/signin" className={buttonClass("secondary")}>
                Sign in
              </Link>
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
        className="tab-bar fixed inset-x-0 bottom-0 z-40 bg-canvas px-2 pb-(--safe-bottom) md:hidden"
      >
        <div className="grid h-14 grid-cols-5">
          {(() => {
            const cells = [
              NAV[0],
              NAV[1],
              null,
              NAV[2],
              {
                href: profile,
                label: user ? "You" : "Sign in",
                icon: IconUserFilled,
                match: (path: string) => path === profile,
              },
            ];
            const at = cells.findIndex((cell) => cell?.match(current));
            return (
              <>
                {cells.map((cell, index) =>
                  cell ? (
                    <IntentLink
                      key={cell.label}
                      href={cell.href}
                      onClick={go(cell.href)}
                      aria-current={index === at ? "page" : undefined}
                      className={cn(
                        "flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors",
                        index === at ? "text-ink" : "text-ink-3",
                      )}
                    >
                      <cell.icon size={22} />
                      {cell.label}
                    </IntentLink>
                  ) : (
                    <button
                      key="upload"
                      type="button"
                      onClick={startUpload}
                      className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-ink-3"
                    >
                      <IconUpload size={22} stroke={2.25} />
                      Upload
                    </button>
                  ),
                )}
              </>
            );
          })()}
        </div>
      </nav>

      <CommandSearch open={searchOpen} initial={query} onClose={closeSearch} />
    </div>
  );
}

function AccountMenu() {
  const { user, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const esc = (event: KeyboardEvent) =>
      event.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);

  const isAdmin = Boolean(user?.isGlobalAdmin || user?.hasAdminAccess);
  const items = [
    ...(user
      ? [
          {
            href: `/users/${user.handle || user.id}`,
            label: "Your profile",
            icon: IconUserFilled,
          },
          {
            href: "/settings",
            label: "Settings",
            icon: IconSettingsFilled,
          },
        ]
      : []),
    ...(isAdmin
      ? [{ href: "/admin", label: "Admin", icon: IconShieldCheckFilled }]
      : []),
    { href: "/developer", label: "API", icon: IconTerminal2 },
  ];
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={user ? "Account" : "Menu"}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex rounded-full bg-raised"
      >
        {user ? (
          <UserAvatar
            user={{
              name: user.name,
              slackId: user.slackId,
              avatarUrl: user.avatarUrl,
            }}
            size="sm"
            className="!size-9"
          />
        ) : (
          <span className="flex size-9 items-center justify-center text-ink">
            <IconMenu2 size={20} stroke={2.75} />
          </span>
        )}
      </button>
      {open ? (
        <div className="menu animate-pop absolute right-0 top-13 z-50 w-64 origin-top-right rounded-panel bg-raised p-2 shadow-[0_24px_60px_-8px_rgb(0_0_0/0.85)] [--from-tilt:4deg]">
          {user ? (
            <div className="px-3 pb-2.5 pt-2">
              <p className="lettering truncate text-xl leading-tight text-ink">
                {user.name}
              </p>
              {user.handle ? (
                <p className="truncate text-[13px] text-ink-2">
                  @{user.handle}
                </p>
              ) : null}
            </div>
          ) : null}
          {items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className="flex items-center gap-3 rounded-ctl px-3 py-2.5 text-[15px] font-semibold text-ink hover:bg-hover"
            >
              <item.icon size={19} stroke={2.25} className="text-ink-2" />
              {item.label}
            </Link>
          ))}
          {user ? (
            <button
              type="button"
              onClick={signOut}
              className="flex w-full items-center gap-3 rounded-ctl px-3 py-2.5 text-left text-[15px] font-semibold text-ink hover:bg-hover"
            >
              <IconLogout size={19} stroke={2.25} className="text-ink-2" />
              Sign out
            </button>
          ) : null}
          <div className="mt-1 border-t border-line px-3 pb-3 pt-3">
            <p className="mb-2 text-[13px] font-semibold text-ink-2">Jiggle</p>
            <JigglePicker small />
          </div>
          <div className="flex gap-4 border-t border-line px-3 pb-1 pt-3 text-[13px] font-medium text-ink-3">
            <Link
              href="/privacy"
              onClick={() => setOpen(false)}
              className="hover:text-ink"
            >
              Privacy
            </Link>
            <Link
              href="/imprint"
              onClick={() => setOpen(false)}
              className="hover:text-ink"
            >
              Imprint
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
