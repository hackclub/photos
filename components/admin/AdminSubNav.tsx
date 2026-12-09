"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/cn";

const TABS = [
  { label: "Overview", href: "/admin", global: true },
  { label: "Reports", href: "/admin/reports", global: true },
  { label: "Blur requests", href: "/admin/blur-requests", global: true },
  { label: "Albums", href: "/admin/events", global: false },
  { label: "Folders", href: "/admin/series", global: false },
  { label: "Users", href: "/admin/users", global: true },
  { label: "Storage", href: "/admin/storage", global: true },
  { label: "Faces", href: "/admin/faces", global: true },
  { label: "Audit", href: "/admin/audit", global: true },
  { label: "API keys", href: "/admin/api-keys", global: true },
];

export function AdminSubNav() {
  const pathname = usePathname();
  const { user } = useAuth();
  const tabs = user?.isGlobalAdmin ? TABS : TABS.filter((tab) => !tab.global);

  return (
    <nav
      aria-label="Admin"
      className="sticky top-0 z-20 border-b border-line bg-canvas"
    >
      <div className="flex gap-1 overflow-x-auto px-4 [scrollbar-width:none] sm:px-6 [&::-webkit-scrollbar]:hidden">
        {tabs.map((tab) => {
          const active =
            tab.href === "/admin"
              ? pathname === "/admin"
              : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              prefetch={false}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative shrink-0 whitespace-nowrap px-2.5 py-3 text-sm transition-colors",
                active ? "text-ink" : "text-ink-3 hover:text-ink-2",
              )}
            >
              {tab.label}
              {active ? (
                <span className="absolute inset-x-2.5 bottom-0 h-px bg-ink" />
              ) : null}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
