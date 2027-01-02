"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { label: "Overview", href: "/admin" },
  { label: "Reports", href: "/admin/reports" },
  { label: "Blur requests", href: "/admin/blur-requests" },
  { label: "Albums", href: "/admin/events", forOrganizers: true },
  { label: "Folders", href: "/admin/series", forOrganizers: true },
  { label: "Users", href: "/admin/users" },
  { label: "Storage", href: "/admin/storage" },
  { label: "Faces", href: "/admin/faces" },
  { label: "Audit", href: "/admin/audit" },
  { label: "API keys", href: "/admin/api-keys" },
];

export function AdminNav({ isGlobalAdmin }: { isGlobalAdmin: boolean }) {
  const pathname = usePathname();
  const tabs = TABS.filter((tab) => isGlobalAdmin || tab.forOrganizers);
  const isOn = (href: string) =>
    pathname === href || (href !== "/admin" && pathname.startsWith(`${href}/`));
  return (
    <nav
      aria-label="Admin"
      className="sub-bar no-scrollbar flex gap-1 overflow-x-auto px-1 pb-2 pt-0.5 sm:px-3"
    >
      {tabs.map(({ label, href }) => (
        <Link
          key={href}
          href={href}
          prefetch={false}
          aria-current={isOn(href) ? "page" : undefined}
          className="shrink-0 whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-bold text-ink-2 transition-[transform,background-color,color] duration-200 hover:text-ink aria-[current]:bg-raised aria-[current]:text-ink jiggly:active:scale-90"
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
