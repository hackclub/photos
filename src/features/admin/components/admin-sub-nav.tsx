"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/layout/auth-provider";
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
    <nav aria-label="Admin" className="sub-bar">
      <div className="no-scrollbar flex gap-1 overflow-x-auto px-1 pb-2 pt-0.5 sm:px-3">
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
                "shrink-0 whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-bold transition-[transform,background-color,color] duration-200 jiggly:active:scale-90",
                active ? "bg-raised text-ink" : "text-ink-2 hover:text-ink",
              )}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
