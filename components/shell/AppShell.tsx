"use client";

import {
  IconAlbum,
  IconLogout,
  IconMap2,
  IconPhoto,
  IconSearch,
  IconSettings,
  IconShieldCheck,
  IconTerminal2,
  IconUpload,
  IconUser,
} from "@tabler/icons-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/providers/AuthProvider";
import { BrandWordmark } from "@/components/ui/BrandWordmark";
import { buttonClass } from "@/components/ui/button-class";
import UserAvatar from "@/components/ui/UserAvatar";
import { cn } from "@/lib/cn";
import { CommandSearch } from "./CommandSearch";
import { PrivateFaceFind } from "./PrivateFaceFind";
import { UploadDialog } from "./UploadDialog";

const NAV = [
  {
    href: "/",
    label: "Photos",
    icon: IconPhoto,
    match: (p: string) => p === "/",
  },
  {
    href: "/events",
    label: "Albums",
    icon: IconAlbum,
    match: (p: string) => p.startsWith("/events") || p.startsWith("/series"),
  },
  {
    href: "/map",
    label: "Map",
    icon: IconMap2,
    match: (p: string) => p.startsWith("/map"),
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "/";
  const { user } = useAuth();
  const [searchOpen, setSearchOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const isAdmin = Boolean(user?.isGlobalAdmin || user?.hasAdminAccess);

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

  return (
    <div className="min-h-dvh">
      {/* sidebar */}
      <aside
        id="desktop-sidebar"
        className="fixed inset-y-0 left-0 z-40 hidden w-[72px] flex-col overflow-x-hidden border-r border-line bg-canvas lg:flex"
      >
        <Link
          href="/"
          aria-label="Photos home"
          className="flex h-14 shrink-0 items-center justify-center"
        >
          <Image
            src="/brand/icon.png"
            alt=""
            width={32}
            height={32}
            unoptimized
            className="size-8"
          />
        </Link>
        <nav
          className="flex flex-1 flex-col gap-0.5 px-2 pt-2"
          aria-label="Primary"
        >
          {NAV.map((item) => (
            <NavLink key={item.href} {...item} active={item.match(pathname)} />
          ))}
          {isAdmin ? (
            <>
              <div className="mx-3 my-3 h-px bg-line" />
              <NavLink
                href="/admin"
                label="Admin"
                icon={IconShieldCheck}
                active={pathname.startsWith("/admin")}
              />
            </>
          ) : null}
        </nav>
        <div className="space-y-1 px-2 py-4 text-xs text-ink-3">
          <div className="flex flex-col items-center gap-2">
            <Link href="/privacy" className="hover:text-ink-2">
              Privacy
            </Link>
            <Link href="/imprint" className="hover:text-ink-2">
              Imprint
            </Link>
          </div>
        </div>
      </aside>

      <div className="lg:pl-[72px]">
        {/* top bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-canvas/95 px-3 pt-[env(safe-area-inset-top)] sm:px-6">
          <Link
            href="/"
            className="flex items-center gap-2 lg:hidden"
            aria-label="Photos"
          >
            <BrandWordmark decorative className="w-20 shrink-0" />
          </Link>
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="group flex h-10 min-w-0 flex-1 items-center gap-3 rounded-full bg-surface px-4 text-left text-sm text-ink-3 transition-colors hover:bg-raised sm:max-w-xl lg:absolute lg:left-1/2 lg:top-1/2 lg:w-[calc(100%_-_12rem)] lg:max-w-xl lg:-translate-x-1/2 lg:-translate-y-1/2 lg:flex-none"
          >
            <IconSearch size={18} stroke={1.75} />
            <span className="min-w-0 flex-1 truncate">
              Search photos, albums, people
            </span>
            <kbd className="hidden rounded border border-line px-1.5 font-mono text-[11px] text-ink-3 sm:block">
              ⌘K
            </kbd>
          </button>
          <div className="ml-auto flex items-center gap-2">
            <PrivateFaceFind />
            {user ? (
              <>
                {pathname === "/" ? (
                  <button
                    type="button"
                    aria-label="Upload photos"
                    title="Upload photos"
                    onClick={() => setUploadOpen(true)}
                    className={buttonClass(
                      "primary",
                      "md",
                      "size-10 rounded-full p-0",
                    )}
                  >
                    <IconUpload size={20} stroke={1.75} />
                  </button>
                ) : null}
                <AccountMenu />
              </>
            ) : (
              <Link
                href="/auth/signin"
                className={buttonClass("primary", "md", "rounded-full px-4")}
              >
                Sign in
              </Link>
            )}
          </div>
        </header>

        <main className="min-h-[calc(100dvh-3.5rem)] pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-0">
          {children}
        </main>
      </div>

      {/* mobile tabs */}
      <nav
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-canvas pb-[env(safe-area-inset-bottom)] lg:hidden"
        aria-label="Primary"
      >
        {NAV.map((item) => {
          const active = item.match(pathname);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium",
                active ? "text-ink" : "text-ink-3",
              )}
            >
              <item.icon size={22} stroke={active ? 2 : 1.5} />
              {item.label}
            </Link>
          );
        })}
        {isAdmin ? (
          <Link
            href="/admin"
            className={cn(
              "flex h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium",
              pathname.startsWith("/admin") ? "text-ink" : "text-ink-3",
            )}
          >
            <IconShieldCheck size={22} stroke={1.5} />
            Admin
          </Link>
        ) : null}
      </nav>

      <CommandSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
      {uploadOpen ? (
        <UploadDialog onClose={() => setUploadOpen(false)} />
      ) : null}
    </div>
  );
}

function NavLink({
  href,
  label,
  icon: Icon,
  active,
}: {
  href: string;
  label: string;
  icon: typeof IconPhoto;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      aria-label={label}
      title={label}
      className={cn(
        "flex h-10 items-center justify-center rounded-full text-sm font-medium transition-colors",
        active
          ? "bg-raised text-ink"
          : "text-ink-2 hover:bg-surface hover:text-ink",
      )}
    >
      <Icon size={20} stroke={active ? 2 : 1.5} className="shrink-0" />
    </Link>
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

  if (!user) return null;
  const profile = `/users/${user.handle || user.id}`;
  const items = [
    { href: profile, label: "Your photos", icon: IconUser },
    {
      href: "/settings/data-export",
      label: "Data & privacy",
      icon: IconSettings,
    },
    { href: "/developer", label: "Developer", icon: IconTerminal2 },
  ];
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label="Account"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex size-9 items-center justify-center rounded-full ring-offset-2 ring-offset-canvas transition hover:ring-2 hover:ring-line-strong"
      >
        <UserAvatar
          user={{
            name: user.name,
            slackId: user.slackId,
            avatarUrl: user.avatarUrl,
          }}
          size="sm"
        />
      </button>
      {open ? (
        <div className="absolute right-0 top-11 z-50 w-64 overflow-hidden rounded-panel border border-line-strong bg-raised py-1 shadow-2xl">
          <div className="border-b border-line px-4 py-3">
            <p className="truncate text-sm font-medium text-ink">{user.name}</p>
            {user.handle ? (
              <p className="truncate text-xs text-ink-3">@{user.handle}</p>
            ) : null}
          </div>
          {items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className="flex items-center gap-3 px-4 py-2 text-sm text-ink hover:bg-hover"
            >
              <item.icon size={17} stroke={1.6} className="text-ink-2" />
              {item.label}
            </Link>
          ))}
          <button
            type="button"
            onClick={signOut}
            className="flex w-full items-center gap-3 border-t border-line px-4 py-2 text-left text-sm text-ink hover:bg-hover"
          >
            <IconLogout size={17} stroke={1.6} className="text-ink-2" />
            Sign out
          </button>
        </div>
      ) : null}
    </div>
  );
}
